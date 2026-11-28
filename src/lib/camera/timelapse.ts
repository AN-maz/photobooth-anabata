/**
 * POV timelapse of the whole photo session.
 *
 * While shooting, the composited camera view (effect + countdown + flash +
 * "Foto n/m" label + polaroid of each shot) is sampled into small JPEG frames —
 * sparsely while idle, densely around the countdown and the shot itself.
 * `finish()` then plays those frames into a 30 fps video, so idle time flies
 * by (~7×), the countdown stays readable (~3×) and every shot lands at near
 * real-time. Time on the keep/retake review screen is paused out.
 *
 * Memory stays bounded: frames are ~60–90 KB JPEGs, capped at MAX_FRAMES
 * (idle frames get thinned out first).
 */

import { CanvasClipRecorder, type LiveClip } from "./recorder";
import { loadImage } from "../strip/canvas";

const MAX_WIDTH = 960;
const JPEG_QUALITY = 0.82;
const OUTPUT_FPS = 30;
const BITRATE = 5_000_000;
/** Sample spacing per phase; output plays 1 frame per OUTPUT_FPS tick. */
const SAMPLE_MS = { idle: 250, countdown: 100, shot: 50 } as const;
const POLAROID_MS = 1100;
const FLASH_MS = 220;
const MAX_FRAMES = 900;
const END_CARD_MS = 1600;
const LOGO_SRC = "/logo.png";

type Phase = keyof typeof SAMPLE_MS;

interface Frame {
  blob: Blob;
  phase: Phase;
}

export class TimelapseRecorder {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private frames: Frame[] = [];
  private lastSample = 0;
  private encoding = 0;
  private recording = false;
  private started = false;
  private finished = false;

  /** Current countdown number shown in the video (null = none). */
  countdown: number | null = null;
  /** e.g. "Foto 2 dari 3". */
  label = "";
  private flashAt = -Infinity;
  private polaroid: { img: HTMLImageElement; at: number } | null = null;

  constructor() {
    this.canvas = document.createElement("canvas");
    this.ctx = this.canvas.getContext("2d");
  }

  get active(): boolean {
    return this.recording;
  }

  get hasFootage(): boolean {
    return this.frames.length > 0;
  }

  /** Starts (or resumes after a review pause) sampling from the preview canvas. */
  start(source: HTMLCanvasElement): void {
    if (this.finished) return;
    if (!this.started) {
      const scale = Math.min(1, MAX_WIDTH / Math.max(1, source.width));
      this.canvas.width = Math.max(2, Math.round((source.width * scale) / 2) * 2);
      this.canvas.height = Math.max(2, Math.round((source.height * scale) / 2) * 2);
      this.started = true;
    }
    this.recording = true;
    this.lastSample = 0;
  }

  /** Stops sampling (keep/retake review screen). */
  pause(): void {
    this.recording = false;
  }

  flash(): void {
    this.flashAt = performance.now();
  }

  /** Shows the captured photo as a polaroid for a moment. */
  showShot(photo: string): void {
    const img = new Image();
    img.src = photo;
    this.polaroid = { img, at: performance.now() };
  }

  private phase(now: number): Phase {
    if (now - this.flashAt < POLAROID_MS || (this.polaroid && now - this.polaroid.at < POLAROID_MS)) return "shot";
    if (this.countdown !== null) return "countdown";
    return "idle";
  }

  /** Call every animation frame with the live preview canvas. */
  draw(source: HTMLCanvasElement): void {
    if (!this.recording || !this.ctx) return;
    const now = performance.now();
    const phase = this.phase(now);
    if (now - this.lastSample < SAMPLE_MS[phase]) return;
    if (this.encoding > 3) return; // encoder busy: skip rather than pile up
    this.lastSample = now;

    this.compose(source, now);
    this.encoding += 1;
    this.canvas.toBlob(
      (blob) => {
        this.encoding -= 1;
        if (!blob || this.finished) return;
        this.frames.push({ blob, phase });
        if (this.frames.length > MAX_FRAMES) this.thin();
      },
      "image/jpeg",
      JPEG_QUALITY,
    );
  }

  /** Drops every other idle frame (long sessions just get a faster timelapse). */
  private thin(): void {
    let idle = 0;
    this.frames = this.frames.filter((f) => f.phase !== "idle" || idle++ % 2 === 0);
  }

  private compose(source: HTMLCanvasElement, now: number): void {
    const ctx = this.ctx!;
    const { width: w, height: h } = this.canvas;
    ctx.drawImage(source, 0, 0, w, h);

    if (this.label) {
      const size = Math.round(h * 0.045);
      ctx.font = `800 ${size}px system-ui, -apple-system, sans-serif`;
      const text = `LAZYDAZY • ${this.label.toUpperCase()}`;
      const pad = size * 0.5;
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = "rgba(23,34,59,0.85)";
      ctx.fillRect(pad, pad, tw + pad * 2, size + pad);
      ctx.fillStyle = "#B4E834";
      ctx.textBaseline = "middle";
      ctx.textAlign = "start";
      ctx.fillText(text, pad * 2, pad + (size + pad) / 2);
    }

    if (this.countdown !== null) {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fillRect(0, 0, w, h);
      const size = Math.round(h * 0.42);
      ctx.font = `900 ${size}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = Math.max(4, size * 0.06);
      ctx.strokeStyle = "#17223B";
      ctx.strokeText(String(this.countdown), w / 2, h / 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(String(this.countdown), w / 2, h / 2);
      ctx.textAlign = "start";
    }

    if (this.polaroid && now - this.polaroid.at < POLAROID_MS && this.polaroid.img.complete) {
      const t = (now - this.polaroid.at) / POLAROID_MS;
      const ease = 1 - Math.pow(1 - Math.min(1, t * 3), 3);
      ctx.fillStyle = `rgba(23,34,59,${0.55 * ease})`;
      ctx.fillRect(0, 0, w, h);
      const pw = w * 0.62;
      const ph = pw * (h / w);
      const border = pw * 0.05;
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((-4 * Math.PI) / 180);
      ctx.scale(1.25 - 0.25 * ease, 1.25 - 0.25 * ease);
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-pw / 2 - border, -ph / 2 - border, pw + border * 2, ph + border * 3.2);
      ctx.drawImage(this.polaroid.img, -pw / 2, -ph / 2, pw, ph);
      ctx.restore();
    }

    const flashT = now - this.flashAt;
    if (flashT < FLASH_MS) {
      ctx.fillStyle = `rgba(255,255,255,${1 - flashT / FLASH_MS})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private endCard(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, logo: HTMLImageElement | null): void {
    ctx.fillStyle = "#FFFDF5";
    ctx.fillRect(0, 0, w, h);
    const scale = 0.9 + 0.1 * Math.min(1, t * 4);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    if (logo) {
      // Fit the brand logo in ~70% of the card, keeping its aspect ratio.
      const fit = Math.min((w * 0.7) / logo.naturalWidth, (h * 0.7) / logo.naturalHeight);
      const lw = logo.naturalWidth * fit;
      const lh = logo.naturalHeight * fit;
      ctx.drawImage(logo, -lw / 2, -lh / 2, lw, lh);
    } else {
      // Logo failed to load: plain wordmark so the card isn't empty.
      const big = Math.round(h * 0.16);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `900 ${big}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = "#EC2A87";
      ctx.fillText("LAZYDAZY", 0, 0);
    }
    ctx.restore();
  }

  /**
   * Renders the collected frames into the timelapse video. Takes roughly the
   * video's own length (MediaRecorder records in real time); the camera is no
   * longer needed. Resolves null when nothing was recorded or recording isn't
   * supported.
   */
  async finish(onProgress?: (fraction: number) => void): Promise<LiveClip | null> {
    this.recording = false;
    // Let in-flight JPEG encodes land.
    for (let i = 0; i < 20 && this.encoding > 0; i++) await new Promise((r) => setTimeout(r, 25));
    this.finished = true;
    const frames = this.frames;
    this.frames = [];
    if (frames.length === 0) return null;

    const { width: w, height: h } = this.canvas;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    // Some browsers only capture canvases that are in the document.
    Object.assign(out.style, { position: "fixed", left: "-10000px", top: "0", width: "1px", height: "1px", opacity: "0", pointerEvents: "none" });
    document.body.appendChild(out);
    const ctx = out.getContext("2d");
    const recorder = new CanvasClipRecorder(out, OUTPUT_FPS, BITRATE);

    try {
      if (!ctx) return null;
      const logo = await loadImage(LOGO_SRC).catch(() => null);
      const first = await createImageBitmap(frames[0].blob);
      ctx.drawImage(first, 0, 0, w, h);
      first.close();
      if (!recorder.start()) return null;

      const tick = 1000 / OUTPUT_FPS;
      const total = frames.length * tick + END_CARD_MS;
      const t0 = performance.now();
      const waitUntil = (ms: number) =>
        new Promise((r) => setTimeout(r, Math.max(0, t0 + ms - performance.now())));

      for (let i = 0; i < frames.length; i++) {
        const bmp = await createImageBitmap(frames[i].blob);
        await waitUntil(i * tick);
        ctx.drawImage(bmp, 0, 0, w, h);
        bmp.close();
        if (frames[i].phase === "idle") {
          // Small "fast-forward" mark so it reads as a timelapse.
          const s = Math.round(h * 0.04);
          ctx.font = `800 ${s}px system-ui, -apple-system, sans-serif`;
          ctx.textAlign = "end";
          ctx.textBaseline = "bottom";
          ctx.fillStyle = "rgba(255,255,255,0.85)";
          ctx.fillText("▶▶", w - s * 0.6, h - s * 0.5);
          ctx.textAlign = "start";
        }
        onProgress?.(((i + 1) * tick) / total);
      }

      const cardStart = frames.length * tick;
      for (let t = 0; t < END_CARD_MS; t += tick) {
        await waitUntil(cardStart + t);
        this.endCard(ctx, w, h, t / END_CARD_MS, logo);
        onProgress?.((cardStart + t) / total);
      }
      await waitUntil(total);
      onProgress?.(1);
      return await recorder.stop();
    } catch (err) {
      console.error("[timelapse] render failed:", err);
      await recorder.stop();
      return null;
    } finally {
      out.remove();
    }
  }

  /** Throws the footage away (session left half-way). */
  discard(): void {
    this.recording = false;
    this.finished = true;
    this.frames = [];
  }
}
