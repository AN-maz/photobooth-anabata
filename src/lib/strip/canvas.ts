/**
 * Route Supabase Storage URLs through our same-origin proxy so canvas draws never
 * hit CORS taint. Data URLs and same-origin paths pass through unchanged.
 */
export function toCanvasSrc(src: string): string {
  if (!src) return src;
  if (src.startsWith("data:") || src.startsWith("blob:") || src.startsWith("/")) return src;
  try {
    const url = new URL(src, typeof window !== "undefined" ? window.location.href : "http://localhost");
    if (typeof window !== "undefined" && url.origin === window.location.origin) return src;
    return `/api/img-proxy?src=${encodeURIComponent(src)}`;
  } catch {
    return src;
  }
}

/**
 * Bulletproof image loader for canvas use. Cross-origin images (Supabase Storage)
 * are fetched through our same-origin proxy, converted to a Blob, and loaded via a
 * `blob:` URL — always same-origin to the document, so canvases stay untainted no
 * matter what CORS state the browser cache is in.
 * Falls back to a direct <img> load if fetch fails (data:/blob:/relative URLs).
 */
const IMAGE_TIMEOUT_MS = 10_000;
const imageCache = new Map<string, Promise<HTMLImageElement>>();

function decode(url: string, crossOrigin = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image decode failed"));
    img.src = url;
  });
}

async function fetchAsImage(url: string, mode: RequestMode): Promise<HTMLImageElement> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), IMAGE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { mode, cache: "force-cache", signal: ctrl.signal });
    if (!res.ok) throw new Error(`fetch ${res.status}`);
    const objectUrl = URL.createObjectURL(await res.blob());
    // The object URL stays alive: the cached image keeps pointing at it.
    return await decode(objectUrl);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Canvas-safe image loader. Remote images are fetched as blobs so they never
 * taint the canvas: straight from the origin when it sends CORS headers
 * (Supabase Storage does — fastest, CDN cached), else via /api/img-proxy.
 * Results are cached per URL, so preloading a frame makes later renders instant.
 */
export function loadImage(src: string): Promise<HTMLImageElement> {
  if (src.startsWith("data:") || src.startsWith("blob:")) return decode(src);

  const cached = imageCache.get(src);
  if (cached) return cached;

  const proxied = toCanvasSrc(src);
  const promise = (async () => {
    if (proxied !== src) {
      try {
        return await fetchAsImage(src, "cors");
      } catch {
        // No CORS on the origin (or blocked): fall through to the proxy.
      }
    }
    try {
      return await fetchAsImage(proxied, "same-origin");
    } catch {
      // Last resort: may taint the canvas, but at least the image shows.
      return decode(src, true);
    }
  })();
  imageCache.set(src, promise);
  promise.catch(() => imageCache.delete(src)); // allow a retry after failure
  return promise;
}

/** Anything that can fill a strip slot: still photo, live clip, or canvas. */
export type SlotSource = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

function sourceSize(src: SlotSource): { w: number; h: number } {
  if (src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight };
  return { w: src.width, h: src.height };
}

/** User tweak of one photo inside its slot: zoom >= 1, pan -1..1 (0 = centred). */
export interface PhotoAdjust {
  zoom: number;
  x: number;
  y: number;
}

export const DEFAULT_ADJUST: PhotoAdjust = { zoom: 1, x: 0, y: 0 };
export const MAX_ZOOM = 3;

export function clampAdjust(a: PhotoAdjust): PhotoAdjust {
  const c = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);
  return { zoom: c(a.zoom, 1, MAX_ZOOM), x: c(a.x, -1, 1), y: c(a.y, -1, 1) };
}

/** Where a photo lands in a slot: cover-fit, then zoom, then pan. Never leaves a gap. */
export function coverRect(
  srcW: number, srcH: number, x: number, y: number, w: number, h: number, adjust?: PhotoAdjust,
) {
  const a = clampAdjust(adjust ?? DEFAULT_ADJUST);
  const scale = Math.max(w / srcW, h / srcH) * a.zoom;
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  return {
    dx: x + (w - drawW) / 2 - (a.x * (drawW - w)) / 2,
    dy: y + (h - drawH) / 2 - (a.y * (drawH - h)) / 2,
    drawW,
    drawH,
    /** Pixels the photo can still move along each axis (half of the overflow). */
    rangeX: (drawW - w) / 2,
    rangeY: (drawH - h) / 2,
  };
}

/**
 * Cover-fits `src` into the rect and draws it clipped. Grayscale uses the
 * "saturation" blend mode instead of ctx.filter, which Safari does not support.
 */
export function drawCoverInRect(
  ctx: CanvasRenderingContext2D,
  src: SlotSource,
  x: number,
  y: number,
  w: number,
  h: number,
  grayscale: boolean,
  adjust?: PhotoAdjust,
): void {
  const { w: srcW, h: srcH } = sourceSize(src);
  if (!srcW || !srcH) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const r = coverRect(srcW, srcH, x, y, w, h, adjust);
  ctx.drawImage(src, r.dx, r.dy, r.drawW, r.drawH);

  if (grayscale) {
    ctx.globalCompositeOperation = "saturation";
    ctx.fillStyle = "#808080";
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/**
 * Draw multiple photos as a vertical strip with optional frame overlay.
 * Each photo is cover-fitted (cropped to fill) its slot.
 */
export function drawStrip(
  ctx: CanvasRenderingContext2D,
  width: number,
  slotHeight: number,
  photos: SlotSource[],
  frameImg: HTMLImageElement | null,
  grayscale: boolean,
  adjust?: PhotoAdjust[],
): void {
  const totalHeight = slotHeight * photos.length;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, width, totalHeight);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, totalHeight);

  photos.forEach((photo, i) => {
    drawCoverInRect(ctx, photo, 0, i * slotHeight, width, slotHeight, grayscale, adjust?.[i]);
  });

  if (frameImg) {
    ctx.drawImage(frameImg, 0, 0, width, totalHeight);
  }
}

export interface FrameSlot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type SlotMode = "transparent" | "white";

export interface FrameSlotData {
  frameWidth: number;
  frameHeight: number;
  slots: FrameSlot[];
  /** How the frame marks photo slots. "transparent": alpha-punch cutouts (photo behind frame).
   *  "white": solid white boxes (photo drawn on top of frame). */
  mode?: SlotMode;
}

/**
 * Draw photos at exact frame slot positions (pixel-accurate overlay).
 * Canvas must already be sized to frameWidth × frameHeight (or scaled equivalent).
 *
 * Rendering order depends on `mode`:
 *   - "transparent" (default): photos are drawn first, frame overlaid on top —
 *     transparent slot cutouts reveal the photos.
 *   - "white": frame is drawn first, photos overlaid on top of the white boxes —
 *     for Canva-style frames where slots are solid white placeholders.
 */
export function drawStripWithSlots(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  photos: SlotSource[],
  frameImg: HTMLImageElement,
  slots: FrameSlot[],
  nativeFrameWidth: number,
  nativeFrameHeight: number,
  grayscale: boolean,
  mode: SlotMode = "transparent",
  adjust?: PhotoAdjust[],
): void {
  const scaleX = canvasWidth / nativeFrameWidth;
  const scaleY = canvasHeight / nativeFrameHeight;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  if (mode === "white") {
    ctx.drawImage(frameImg, 0, 0, canvasWidth, canvasHeight);
  }

  photos.forEach((photo, i) => {
    if (i >= slots.length) return;
    const slot = slots[i];
    drawCoverInRect(
      ctx, photo,
      slot.x * scaleX, slot.y * scaleY, slot.w * scaleX, slot.h * scaleY,
      grayscale, adjust?.[i],
    );
  });

  if (mode === "transparent") {
    ctx.drawImage(frameImg, 0, 0, canvasWidth, canvasHeight);
  }
}

/**
 * Retrieve slot data for a frame. First attempts to fetch a sidecar `.slots.json` file.
 * If not present or invalid, falls back to automatic pixel detection.
 */
const slotDataCache = new Map<string, Promise<FrameSlotData | null>>();

/** Cached per frame + photo count: alpha detection scans millions of pixels. */
export function getFrameSlotData(
  frameSrc: string,
  frameImg: HTMLImageElement,
  expectedCount: number,
): Promise<FrameSlotData | null> {
  const key = `${expectedCount}|${frameSrc}`;
  let cached = slotDataCache.get(key);
  if (!cached) {
    cached = computeFrameSlotData(frameSrc, frameImg, expectedCount);
    slotDataCache.set(key, cached);
    cached.catch(() => slotDataCache.delete(key));
  }
  return cached;
}

/** Warm the caches for a frame so the edit step renders without waiting. */
export function preloadFrame(frameSrc: string, expectedCount: number): void {
  loadImage(frameSrc)
    .then((img) => getFrameSlotData(frameSrc, img, expectedCount))
    .catch(() => undefined);
}

async function computeFrameSlotData(
  frameSrc: string,
  frameImg: HTMLImageElement,
  expectedCount: number,
): Promise<FrameSlotData | null> {
  // 1. Try the sidecar .slots.json written by the admin slot editor.
  //    Use no-store so cached 502s from missing files don't block newly-saved slots.
  //    Use AbortController timeout so missing files fail fast.
  try {
    const qIdx = frameSrc.indexOf("?");
    const pathPart = qIdx >= 0 ? frameSrc.slice(0, qIdx) : frameSrc;
    const jsonPath = pathPart.replace(/\.(png|jpg|jpeg|webp)$/i, ".slots.json");
    if (jsonPath !== pathPart) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        // Direct first (Supabase sends CORS headers), proxy as a fallback.
        const res = await fetch(jsonPath, { cache: "no-store", signal: controller.signal })
          .catch(() => fetch(toCanvasSrc(jsonPath), { cache: "no-store", signal: controller.signal }));
        if (res.ok) {
          const json = await res.json();
          if (
            json &&
            typeof json.frameWidth === "number" &&
            typeof json.frameHeight === "number" &&
            Array.isArray(json.slots) &&
            json.slots.length >= expectedCount
          ) {
            return {
              frameWidth: json.frameWidth,
              frameHeight: json.frameHeight,
              slots: json.slots.slice(0, expectedCount),
              mode: (json.mode as SlotMode) ?? "transparent",
            };
          }
        }
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    // Ignore fetch/timeout error, fallback to pixel detection
  }

  // 2. Fallback to pixel detection from alpha or white cutouts
  const detected = detectSlotsFromAlpha(frameImg, expectedCount);
  if (detected) return detected;

  // 2.5. Smoothed detection — handles frames where decorations inside slots
  //      fragment the band detection above. Uses a moving average over rows so
  //      isolated opaque decoration rows don't break the slot bands.
  const smoothed = detectSlotsSmoothed(frameImg, expectedCount);
  if (smoothed) return smoothed;

  // 3. Last resort: find the bounding box of all transparent pixels and divide
  //    that region equally. Better than full-frame division because it respects
  //    solid borders and outer margins on the frame PNG.
  //    If the frame has NO transparent pixels at all (solid artwork), use mode "white"
  //    so the frame is drawn first and photos are drawn ON TOP — otherwise a solid
  //    frame completely covers the photos, resulting in a blank canvas.
  const landscape = frameImg.naturalWidth > frameImg.naturalHeight;
  const fw = frameImg.naturalWidth;
  const fh = frameImg.naturalHeight;
  const bbox = getTransparentBoundingBox(frameImg);
  if (bbox) {
    // Frame has transparent areas — use transparent mode (frame overlays on top)
    if (landscape) {
      const totalW = bbox.maxX - bbox.minX + 1;
      const slotW = Math.floor(totalW / expectedCount);
      return {
        frameWidth: fw, frameHeight: fh, mode: "transparent",
        slots: Array.from({ length: expectedCount }, (_, i) => ({
          x: bbox.minX + i * slotW, y: bbox.minY,
          w: i === expectedCount - 1 ? bbox.maxX + 1 - (bbox.minX + i * slotW) : slotW,
          h: bbox.maxY - bbox.minY + 1,
        })),
      };
    } else {
      const totalH = bbox.maxY - bbox.minY + 1;
      const slotH = Math.floor(totalH / expectedCount);
      return {
        frameWidth: fw, frameHeight: fh, mode: "transparent",
        slots: Array.from({ length: expectedCount }, (_, i) => ({
          x: bbox.minX, y: bbox.minY + i * slotH,
          w: bbox.maxX - bbox.minX + 1,
          h: i === expectedCount - 1 ? bbox.maxY + 1 - (bbox.minY + i * slotH) : slotH,
        })),
      };
    }
  }
  // 4. No transparent pixels at all (solid artwork frame) — divide equally but use
  //    mode "white" so photos are drawn ON TOP of the frame artwork (visible, not blank).
  //    Positions will be approximate until the user saves proper slots via the admin editor.
  const solidMode: SlotMode = "white";
  if (landscape) {
    const slotW = Math.floor(fw / expectedCount);
    return {
      frameWidth: fw, frameHeight: fh, mode: solidMode,
      slots: Array.from({ length: expectedCount }, (_, i) => ({
        x: i * slotW, y: 0,
        w: i === expectedCount - 1 ? fw - i * slotW : slotW,
        h: fh,
      })),
    };
  } else {
    const slotH = Math.floor(fh / expectedCount);
    return {
      frameWidth: fw, frameHeight: fh, mode: solidMode,
      slots: Array.from({ length: expectedCount }, (_, i) => ({
        x: 0, y: i * slotH,
        w: fw,
        h: i === expectedCount - 1 ? fh - i * slotH : slotH,
      })),
    };
  }
}

/**
 * Returns the bounding box of all transparent pixels in a frame image.
 * Used as a better fallback than full-frame equal division.
 */
function getTransparentBoundingBox(
  frameImg: HTMLImageElement,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const w = frameImg.naturalWidth;
  const h = frameImg.naturalHeight;
  if (!w || !h) return null;
  const off = document.createElement("canvas");
  off.width = w; off.height = h;
  const ctx = off.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(frameImg, 0, 0);
  let data: Uint8ClampedArray;
  try { data = ctx.getImageData(0, 0, w, h).data; } catch { return null; }

  let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] < 128) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  return found ? { minX, minY, maxX, maxY } : null;
}

/**
 * Slot detection using a smoothed row-transparency profile.
 * Handles frames with opaque decorations INSIDE photo slot areas by averaging
 * transparency over a moving window — isolated decoration rows don't break bands.
 * Falls back to bounding-box equal division if smoothing still can't find N bands.
 */
export function detectSlotsSmoothed(
  frameImg: HTMLImageElement,
  expectedCount: number,
): FrameSlotData | null {
  const w = frameImg.naturalWidth;
  const h = frameImg.naturalHeight;
  if (!w || !h) return null;

  const off = document.createElement("canvas");
  off.width = w; off.height = h;
  const ctx = off.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(frameImg, 0, 0);
  let data: Uint8ClampedArray;
  try { data = ctx.getImageData(0, 0, w, h).data; } catch { return null; }

  // Per-row transparency fraction (0–1)
  const rowScore = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let t = 0;
    for (let x = 0; x < w; x++) { if (data[(y * w + x) * 4 + 3] < 128) t++; }
    rowScore[y] = t / w;
  }

  // Smooth with window = 4% of frame height (handles decorations spanning a few rows)
  const W = Math.max(3, Math.floor(h * 0.04));
  const smooth = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let sum = 0, cnt = 0;
    for (let dy = -W; dy <= W; dy++) {
      const yy = y + dy;
      if (yy >= 0 && yy < h) { sum += rowScore[yy]; cnt++; }
    }
    smooth[y] = sum / cnt;
  }

  // A row belongs to a slot band if its smoothed score > 3%
  const THRESHOLD = 0.03;
  const MIN_BAND_PX = Math.max(8, Math.floor(h * 0.04));

  const bands: { start: number; end: number }[] = [];
  let bandStart = -1;
  for (let y = 0; y < h; y++) {
    if (smooth[y] >= THRESHOLD && bandStart < 0) bandStart = y;
    if (smooth[y] < THRESHOLD && bandStart >= 0) {
      if (y - bandStart >= MIN_BAND_PX) bands.push({ start: bandStart, end: y - 1 });
      bandStart = -1;
    }
  }
  if (bandStart >= 0 && h - bandStart >= MIN_BAND_PX) bands.push({ start: bandStart, end: h - 1 });

  const makeSlotFromBand = (yStart: number, yEnd: number): FrameSlot => {
    let minX = w, maxX = 0;
    for (let y = yStart; y <= yEnd; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] < 128) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (minX > maxX) { minX = 0; maxX = w - 1; }
    return { x: minX, y: yStart, w: maxX - minX + 1, h: yEnd - yStart + 1 };
  };

  if (bands.length === expectedCount) {
    return {
      frameWidth: w, frameHeight: h, mode: "transparent",
      slots: bands.map((b) => makeSlotFromBand(b.start, b.end)),
    };
  }

  // If smoothing found bands but wrong count, use their overall bounding extent
  // to do a better-than-full-frame equal division.
  if (bands.length > 0) {
    const minY = bands[0].start;
    const maxY = bands[bands.length - 1].end;
    const slot0 = makeSlotFromBand(minY, maxY);
    const totalH = maxY - minY + 1;
    const slotH = Math.floor(totalH / expectedCount);
    return {
      frameWidth: w, frameHeight: h, mode: "transparent",
      slots: Array.from({ length: expectedCount }, (_, i) => ({
        x: slot0.x,
        y: minY + i * slotH,
        w: slot0.w,
        h: i === expectedCount - 1 ? maxY + 1 - (minY + i * slotH) : slotH,
      })),
    };
  }

  return null;
}

/**
 * Detect photo slots in a frame PNG. Handles two conventions:
 *   1. Alpha-punch: slot cutouts are fully transparent or semi-transparent (frame overlays photos on top)
 *   2. White-box: slots are solid white/near-white rectangles (Canva-style templates)
 * Runs each detection independently, returns whichever finds `expectedCount` slots.
 * Returns null if neither succeeds.
 */
export function detectSlotsFromAlpha(
  frameImg: HTMLImageElement,
  expectedCount: number,
): FrameSlotData | null {
  const w = frameImg.naturalWidth;
  const h = frameImg.naturalHeight;
  if (!w || !h) return null;

  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const ctx = off.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(frameImg, 0, 0);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null; // CORS-tainted canvas
  }

  const isTransparent = (i: number) => data[i + 3] < 128;
  const isWhite = (i: number) =>
    data[i + 3] > 200 && data[i] > 220 && data[i + 1] > 220 && data[i + 2] > 220;

  const transparentSlots = detectByPredicate(data, w, h, isTransparent, expectedCount);
  if (transparentSlots) return { ...transparentSlots, mode: "transparent" };

  const whiteSlots = detectByPredicate(data, w, h, isWhite, expectedCount);
  if (whiteSlots) return { ...whiteSlots, mode: "white" };

  return null;
}

function detectByPredicate(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  match: (pixelIndex: number) => boolean,
  expectedCount: number,
): { frameWidth: number; frameHeight: number; slots: FrameSlot[] } | null {
  const MIN_MATCH_PER_ROW = Math.max(4, Math.floor(w * 0.05));
  const MIN_BAND_HEIGHT = Math.max(8, Math.floor(h * 0.03));
  const MIN_BAND_WIDTH = Math.max(8, Math.floor(w * 0.05));

  const rowMask: boolean[] = new Array(h);
  for (let y = 0; y < h; y++) {
    let count = 0;
    for (let x = 0; x < w; x++) {
      if (match((y * w + x) * 4)) count++;
    }
    rowMask[y] = count >= MIN_MATCH_PER_ROW;
  }

  const bands: { yStart: number; yEnd: number }[] = [];
  let bandStart = -1;
  for (let y = 0; y < h; y++) {
    if (rowMask[y] && bandStart < 0) bandStart = y;
    if (!rowMask[y] && bandStart >= 0) {
      if (y - bandStart >= MIN_BAND_HEIGHT) bands.push({ yStart: bandStart, yEnd: y });
      bandStart = -1;
    }
  }
  if (bandStart >= 0 && h - bandStart >= MIN_BAND_HEIGHT) {
    bands.push({ yStart: bandStart, yEnd: h });
  }
  if (bands.length === 0) return null;

  const slots: FrameSlot[] = [];
  for (const band of bands) {
    const colMask: boolean[] = new Array(w).fill(false);
    for (let x = 0; x < w; x++) {
      let count = 0;
      for (let y = band.yStart; y < band.yEnd; y++) {
        if (match((y * w + x) * 4)) count++;
        if (count >= 2) break;
      }
      colMask[x] = count >= 2;
    }

    let colStart = -1;
    for (let x = 0; x < w; x++) {
      if (colMask[x] && colStart < 0) colStart = x;
      if (!colMask[x] && colStart >= 0) {
        if (x - colStart >= MIN_BAND_WIDTH) {
          slots.push({ x: colStart, y: band.yStart, w: x - colStart, h: band.yEnd - band.yStart });
        }
        colStart = -1;
      }
    }
    if (colStart >= 0 && w - colStart >= MIN_BAND_WIDTH) {
      slots.push({ x: colStart, y: band.yStart, w: w - colStart, h: band.yEnd - band.yStart });
    }
  }

  // Split a single big match region into N equal slots.
  // Decide direction based on region aspect ratio:
  //  - Wide region (landscape) → split horizontally (side-by-side columns)
  //  - Tall region (portrait)  → split vertically (stacked rows)
  if (slots.length === 1 && expectedCount > 1) {
    const s = slots[0];
    const regionAspect = s.w / s.h;
    const splitHorizontal = regionAspect > (expectedCount * 0.5);

    if (splitHorizontal) {
      const perW = Math.floor(s.w / expectedCount);
      const split: FrameSlot[] = Array.from({ length: expectedCount }, (_, i) => ({
        x: s.x + i * perW,
        y: s.y,
        w: perW,
        h: s.h,
      }));
      return { frameWidth: w, frameHeight: h, slots: split };
    } else {
      const perH = Math.floor(s.h / expectedCount);
      const split: FrameSlot[] = Array.from({ length: expectedCount }, (_, i) => ({
        x: s.x,
        y: s.y + i * perH,
        w: s.w,
        h: perH,
      }));
      return { frameWidth: w, frameHeight: h, slots: split };
    }
  }

  if (slots.length !== expectedCount) return null;

  const tightened: FrameSlot[] = slots.map((s) => {
    let minX = s.x + s.w, maxX = s.x, minY = s.y + s.h, maxY = s.y;
    for (let y = s.y; y < s.y + s.h; y++) {
      for (let x = s.x; x < s.x + s.w; x++) {
        if (match((y * w + x) * 4)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (minX > maxX || minY > maxY) return s;
    const tightenedW = maxX - minX + 1;
    const tightenedH = maxY - minY + 1;
    // Protection: if tightening shrinks the slot by > 50% area, keep s
    if (tightenedW * tightenedH < s.w * s.h * 0.5) return s;

    return { x: minX, y: minY, w: tightenedW, h: tightenedH };
  });

  return { frameWidth: w, frameHeight: h, slots: tightened };
}

export function exportAsBlob(
  canvas: HTMLCanvasElement,
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
      },
      "image/jpeg",
      quality
    );
  });
}
