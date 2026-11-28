import { useRef, useEffect, useState } from "react";
import {
  loadImage,
  drawStrip,
  drawStripWithSlots,
  getFrameSlotData,
} from "../../lib/strip/canvas";

// Core composition logic ported 1:1 from the LazyDazy StripCanvas — slot
// layout, drag-to-swap, debounced export and the no-frame fallback are all
// untouched. Only the chrome around the canvas was re-themed (dark cosmic
// glass instead of Neo-Brutalism white card).

/**
 * @typedef {Object} StripCanvasProps
 * @property {string[]} photos
 * @property {string|null} frameSrc
 * @property {boolean} grayscale
 * @property {(dataUrl: string) => void} onStripReady
 * @property {number} [width]
 * @property {string} [watermark]
 * @property {import("../../lib/strip/canvas").PhotoAdjust[]} [adjust]
 * @property {(index: number) => void} [onSlotClick]
 * @property {(from: number, to: number) => void} [onSwap]
 * @property {(scene: SceneInfo) => void} [onScene]
 */

/**
 * @typedef {Object} SceneInfo
 * @property {(ctx: CanvasRenderingContext2D, w: number, h: number, adjust: import("../../lib/strip/canvas").PhotoAdjust[]) => void} draw
 * @property {{x:number,y:number,w:number,h:number}[]} slots
 * @property {number} w
 * @property {number} h
 * @property {HTMLImageElement[]} loaded
 */

const SLOT_HEIGHT = 360;
// 2400px wide → sharp downloads/prints.
const EXPORT_WIDTH = 2400;
const EXPORT_QUALITY = 0.92;

function safeExport(canvas) {
  try {
    return canvas.toDataURL("image/jpeg", EXPORT_QUALITY);
  } catch (err) {
    console.warn("[StripCanvas] export failed (canvas tainted):", err);
    return null;
  }
}

/** Light text with a dark outline, so it reads on any frame colour. Sized relative to the strip width. */
function stampWatermark(ctx, w, h, text) {
  const t = text.trim();
  if (!t) return;
  const size = Math.max(10, Math.round(w * 0.05));
  ctx.save();
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.globalAlpha = 0.75;
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(2, size * 0.18);
  ctx.strokeStyle = "#111";
  ctx.fillStyle = "#fff";
  const y = h - Math.round(size * 0.7);
  ctx.strokeText(t, w / 2, y, w * 0.9);
  ctx.fillText(t, w / 2, y, w * 0.9);
  ctx.restore();
}

/** @typedef {{dispW:number,dispH:number,exportW:number,exportH:number,draw:Function,slots:{x:number,y:number,w:number,h:number}[]}} Layout */
/** @typedef {{layout:Layout,loaded:HTMLImageElement[]}} Scene */

export function StripCanvas({
  photos,
  frameSrc,
  grayscale,
  onStripReady,
  width = 360,
  watermark = "",
  adjust,
  onSlotClick,
  onSwap,
  onScene,
}) {
  const canvasRef = useRef(null);
  const [displayHeight, setDisplayHeight] = useState(
    Math.round(width * (SLOT_HEIGHT / 360)) * (photos.length || 1)
  );
  const [displayWidth, setDisplayWidth] = useState(width);
  const [rendering, setRendering] = useState(true);
  /** Bumped per render; a slower, older render must not draw over a newer one. */
  const renderIdRef = useRef(0);
  const onReadyRef = useRef(onStripReady);
  const adjustRef = useRef(adjust ?? []);
  const sceneRef = useRef(null);
  const sceneCbRef = useRef(onScene);
  useEffect(() => {
    onReadyRef.current = onStripReady;
    adjustRef.current = adjust ?? [];
    sceneCbRef.current = onScene;
  });

  const watermarkRef = useRef(watermark);
  useEffect(() => {
    watermarkRef.current = watermark;
  });

  /** Photo being dragged to another slot; null when idle. `active` = past the drag threshold. */
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const onSwapRef = useRef(onSwap);
  useEffect(() => {
    onSwapRef.current = onSwap;
  });

  /** Cheap redraw of the on-screen canvas only (used while dragging). */
  function drawDisplay() {
    const scene = sceneRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!scene || !canvas || !ctx) return;
    const { layout } = scene;
    layout.draw(ctx, layout.dispW, layout.dispH, adjustRef.current);
    stampWatermark(ctx, layout.dispW, layout.dispH, watermarkRef.current);

    const drag = dragRef.current;
    if (!drag?.active) return;
    const from = layout.slots[drag.from];
    const to = layout.slots[drag.to];
    if (!from) return;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = "rgba(240,222,114,0.9)";
    ctx.strokeRect(from.x + 1.5, from.y + 1.5, from.w - 3, from.h - 3);
    if (to && drag.to !== drag.from) {
      ctx.setLineDash([]);
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#f2b85c";
      ctx.strokeRect(to.x + 2.5, to.y + 2.5, to.w - 5, to.h - 5);
    }
    // Ghost of the photo under the pointer.
    const img = scene.loaded[drag.from];
    if (img && img.width > 0) {
      const gw = from.w * 0.5;
      const gh = gw * (img.height / img.width);
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = "#f0de72";
      ctx.setLineDash([]);
      ctx.lineWidth = 3;
      ctx.drawImage(img, drag.x - gw / 2, drag.y - gh / 2, gw, gh);
      ctx.strokeRect(drag.x - gw / 2, drag.y - gh / 2, gw, gh);
    }
    ctx.restore();
  }

  /** Full-resolution JPEG of the scene (the file the user downloads). */
  function exportScene(scene) {
    const { layout } = scene;
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = layout.exportW;
    exportCanvas.height = layout.exportH;
    const exportCtx = exportCanvas.getContext("2d");
    if (!exportCtx) throw new Error("NO_EXPORT_CANVAS");
    layout.draw(exportCtx, layout.exportW, layout.exportH, adjustRef.current);
    stampWatermark(exportCtx, layout.exportW, layout.exportH, watermarkRef.current);
    const dataUrl = safeExport(exportCanvas);
    if (!dataUrl) throw new Error("EXPORT_TAINTED");
    return dataUrl;
  }

  // Adjust / selection changed after the first render: repaint the preview
  // right away, export (heavy: 2400px) once the user pauses.
  const exportPendingRef = useRef(false);
  useEffect(() => {
    if (!sceneRef.current) return;
    const raf = requestAnimationFrame(drawDisplay);
    exportPendingRef.current = true;
    const t = setTimeout(() => {
      exportPendingRef.current = false;
      const scene = sceneRef.current;
      if (!scene) return;
      try {
        onReadyRef.current(exportScene(scene));
      } catch (err) {
        console.warn("[StripCanvas] re-export failed:", err);
      }
    }, 350);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [adjust]);

  // Leaving the edit step inside the debounce window must not drop the last
  // adjustment: export now, otherwise the download keeps the old strip.
  useEffect(() => {
    return () => {
      const scene = sceneRef.current;
      if (!exportPendingRef.current || !scene) return;
      try {
        onReadyRef.current(exportScene(scene));
      } catch (err) {
        console.warn("[StripCanvas] flush export failed:", err);
      }
    };
  }, []);

  useEffect(() => {
    const renderId = ++renderIdRef.current;
    const isStale = () => renderId !== renderIdRef.current;

    // Scale display to fit a max box while preserving frame aspect: portrait
    // frames fill `width`, landscape ones get widened instead of squished.
    const MAX_H = width * 3;
    const fitDisplay = (frameW, frameH) => {
      const hByW = frameH * (width / frameW);
      if (hByW <= MAX_H) return { w: width, h: Math.round(hByW) };
      return { w: Math.round(frameW * (MAX_H / frameH)), h: MAX_H };
    };

    const layoutFor = (loaded, fi, sd) => {
      if (fi && sd) {
        const { w, h } = fitDisplay(sd.frameWidth, sd.frameHeight);
        return {
          dispW: w,
          dispH: h,
          exportW: EXPORT_WIDTH,
          exportH: Math.round((EXPORT_WIDTH * sd.frameHeight) / sd.frameWidth),
          draw: (ctx, cw, ch, adj) =>
            drawStripWithSlots(ctx, cw, ch, loaded, fi, sd.slots, sd.frameWidth, sd.frameHeight, grayscale, sd.mode, adj),
          slots: sd.slots.slice(0, loaded.length).map((sl) => ({
            x: (sl.x * w) / sd.frameWidth,
            y: (sl.y * h) / sd.frameHeight,
            w: (sl.w * w) / sd.frameWidth,
            h: (sl.h * h) / sd.frameHeight,
          })),
        };
      }
      // No slot data: use the frame's own aspect (or square-ish slots without
      // a frame) and split the slots along the strip.
      const n = loaded.length;
      const hasFrame = !!fi && fi.width > 0 && fi.height > 0;
      const aspect = hasFrame ? fi.height / fi.width : (SLOT_HEIGHT / 360) * n;
      const disp = hasFrame ? fitDisplay(fi.width, fi.height) : { w: width, h: Math.round(width * aspect) };
      return {
        dispW: disp.w,
        dispH: disp.h,
        exportW: EXPORT_WIDTH,
        exportH: Math.round(EXPORT_WIDTH * aspect),
        draw: (ctx, cw, ch, adj) => drawStrip(ctx, cw, Math.round(ch / n), loaded, hasFrame ? fi : null, grayscale, adj),
        slots: loaded.map((_, i) => ({ x: 0, y: (i * disp.h) / n, w: disp.w, h: disp.h / n })),
      };
    };

    const paint = (scene) => {
      const { layout } = scene;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) throw new Error("NO_CANVAS");
      // Bitmap size is only ever set here — see the <canvas> note below.
      canvas.width = layout.dispW;
      canvas.height = layout.dispH;
      setDisplayWidth(layout.dispW);
      setDisplayHeight(layout.dispH);
      sceneRef.current = scene;
      drawDisplay();
      sceneCbRef.current?.({ draw: layout.draw, slots: layout.slots, w: layout.dispW, h: layout.dispH, loaded: scene.loaded });
      return exportScene(scene);
    };

    (async () => {
      setRendering(true);
      try {
        if (photos.length === 0) return;
        const loaded = await Promise.all(photos.map((src) => loadImage(src)));
        if (isStale()) return;

        // Frame + slot data are cached (and preloaded when the frame was
        // picked), so this is usually instant. A failing frame never blocks
        // the strip: it renders without the frame instead.
        let frameImg = null;
        let slotData = null;
        if (frameSrc) {
          try {
            frameImg = await loadImage(frameSrc);
            slotData = await getFrameSlotData(frameSrc, frameImg, photos.length);
          } catch (err) {
            console.warn("[StripCanvas] frame unavailable, rendering without it:", err);
            frameImg = null;
            slotData = null;
          }
        }
        if (isStale()) return;

        let dataUrl;
        try {
          dataUrl = paint({ layout: layoutFor(loaded, frameImg, slotData), loaded });
        } catch (err) {
          console.warn("[StripCanvas] frame render failed, rendering without frame:", err);
          dataUrl = paint({ layout: layoutFor(loaded, null, null), loaded });
        }
        if (!isStale()) onReadyRef.current(dataUrl);
      } catch (err) {
        console.error("[StripCanvas] render failed:", err);
      } finally {
        // Never leave the "Memuat..." overlay up, even if an image failed.
        if (!isStale()) setRendering(false);
      }
    })();
  }, [photos, frameSrc, grayscale, width, watermark]);

  /** Pointer position in display pixels plus the slot under it (-1 = none). */
  function locate(e) {
    const scene = sceneRef.current;
    const canvas = canvasRef.current;
    if (!scene || !canvas) return null;
    const box = canvas.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * scene.layout.dispW;
    const py = ((e.clientY - box.top) / box.height) * scene.layout.dispH;
    const i = scene.layout.slots.findIndex((sl) => px >= sl.x && px <= sl.x + sl.w && py >= sl.y && py <= sl.y + sl.h);
    return { px, py, i };
  }

  function endDrag() {
    const drag = dragRef.current;
    if (drag?.timer) clearTimeout(drag.timer);
    const wasActive = !!drag?.active;
    dragRef.current = null;
    if (canvasRef.current) canvasRef.current.style.cursor = onSlotClick ? "pointer" : "default";
    if (wasActive) drawDisplay();
  }

  function activateDrag() {
    const drag = dragRef.current;
    if (!drag || drag.active) return;
    drag.active = true;
    if (canvasRef.current) canvasRef.current.style.cursor = "grabbing";
    drawDisplay();
  }

  function onPointerDown(e) {
    if (!onSwap || (e.pointerType === "mouse" && e.button !== 0)) return;
    const at = locate(e);
    if (!at || at.i < 0) return;
    endDrag();
    dragRef.current = { from: at.i, to: at.i, x: at.px, y: at.py, startX: e.clientX, startY: e.clientY, active: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    // Touch: a quick swipe scrolls the page, only a press-and-hold starts a drag.
    if (e.pointerType !== "mouse") dragRef.current.timer = setTimeout(activateDrag, 350);
  }

  function onPointerMove(e) {
    const drag = dragRef.current;
    const at = locate(e);
    if (!drag || !at) return;
    if (!drag.active) {
      const moved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (e.pointerType === "mouse") {
        if (moved > 6) activateDrag();
      } else if (moved > 10) {
        endDrag(); // finger moved before the hold: the user is scrolling
        return;
      }
      if (!drag.active) return;
    }
    drag.x = at.px;
    drag.y = at.py;
    drag.to = at.i >= 0 ? at.i : drag.from;
    drawDisplay();
  }

  function onPointerUp() {
    const drag = dragRef.current;
    if (drag?.active) {
      suppressClickRef.current = true;
      if (drag.to !== drag.from) onSwapRef.current?.(drag.from, drag.to);
    }
    endDrag();
  }

  function onClick(e) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (!onSlotClick) return;
    const i = locate(e)?.i ?? -1;
    if (i >= 0) onSlotClick(i);
  }

  // React's touchmove is passive, so stopping the page from scrolling during a
  // drag needs a native, non-passive listener.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const block = (e) => {
      if (dragRef.current?.active) e.preventDefault();
    };
    canvas.addEventListener("touchmove", block, { passive: false });
    return () => canvas.removeEventListener("touchmove", block);
  }, []);

  useEffect(() => () => endDrag(), []);

  return (
    <div
      className="relative inline-block overflow-hidden rounded-xl border border-gold-300/25 shadow-[0_0_32px_rgba(134,65,145,0.35)] bg-night-800/70"
    >
      {rendering && (
        <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center gap-2.5 bg-night-800/90">
          <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-gold-300/30 border-t-gold-300" />
          <span className="font-display text-[10px] font-bold uppercase tracking-widest text-gold-300/80">
            Memuat...
          </span>
        </div>
      )}
      {/* Bitmap size is set only by paint(): writing width/height attributes
          (e.g. via React props) wipes whatever was already drawn. */}
      <canvas
        ref={canvasRef}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endDrag}
        onContextMenu={onSwap ? (e) => e.preventDefault() : undefined}
        style={{
          userSelect: "none",
          WebkitTouchCallout: "none",
          display: "block",
          width: `${displayWidth}px`,
          height: `${displayHeight}px`,
          cursor: onSlotClick ? "pointer" : "default",
        }}
      />
    </div>
  );
}
