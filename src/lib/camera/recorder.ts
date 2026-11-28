/**
 * Records short clips from a canvas (the effect-rendered camera preview), so
 * the "behind the scenes" video shows exactly what the user saw.
 */

export interface LiveClip {
  blob: Blob;
  /** Measured by us — MediaRecorder WebM files often report duration=Infinity. */
  durationMs: number;
  mimeType: string;
}

const MIME_CANDIDATES = [
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

/** Best container the browser can record; MP4 first for WhatsApp/Instagram. */
export function pickRecordingMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return MIME_CANDIDATES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

export function canRecordCanvas(): boolean {
  return (
    typeof HTMLCanvasElement !== "undefined" &&
    "captureStream" in HTMLCanvasElement.prototype &&
    pickRecordingMimeType() !== null
  );
}

export function extensionFor(mimeType: string): "mp4" | "webm" {
  return mimeType.startsWith("video/mp4") ? "mp4" : "webm";
}

export class CanvasClipRecorder {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  /** Recorded time before the current run (pause/resume). */
  private elapsedBefore = 0;
  private paused = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private fps = 30,
    private bitsPerSecond = 2_500_000,
  ) {}

  get recording(): boolean {
    return this.recorder?.state === "recording";
  }

  /** Returns false (and records nothing) when unsupported — callers carry on without a clip. */
  start(): boolean {
    if (this.recording) return true;
    const mimeType = pickRecordingMimeType();
    if (!mimeType || !("captureStream" in this.canvas)) return false;
    try {
      this.stream = this.canvas.captureStream(this.fps);
      this.recorder = new MediaRecorder(this.stream, {
        mimeType,
        videoBitsPerSecond: this.bitsPerSecond,
      });
      this.chunks = [];
      this.recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.chunks.push(e.data);
      };
      this.recorder.start(250);
      this.startedAt = performance.now();
      this.elapsedBefore = 0;
      this.paused = false;
      return true;
    } catch (err) {
      console.warn("[recorder] start failed:", err);
      this.cleanup();
      return false;
    }
  }

  /** Recorded duration so far, excluding paused time. */
  get durationMs(): number {
    return this.elapsedBefore + (this.paused || !this.recorder ? 0 : performance.now() - this.startedAt);
  }

  /** Stops adding frames without ending the file (e.g. while a shot is being reviewed). */
  pause(): void {
    if (this.recorder?.state !== "recording") return;
    try {
      this.recorder.pause();
      this.elapsedBefore += performance.now() - this.startedAt;
      this.paused = true;
    } catch {
      // pause unsupported: keep recording rather than lose the clip
    }
  }

  resume(): void {
    if (this.recorder?.state !== "paused") return;
    try {
      this.recorder.resume();
      this.startedAt = performance.now();
      this.paused = false;
    } catch {
      // ignore: stays paused, stop() still returns what was recorded
    }
  }

  /** Resolves with the clip, or null if nothing was recorded. Never rejects. */
  stop(): Promise<LiveClip | null> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === "inactive") {
      this.cleanup();
      return Promise.resolve(null);
    }
    const durationMs = this.durationMs;
    return new Promise((resolve) => {
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || pickRecordingMimeType() || "video/webm";
        const blob = new Blob(this.chunks, { type: mimeType.split(";")[0] });
        this.cleanup();
        resolve(blob.size > 0 ? { blob, durationMs, mimeType } : null);
      };
      recorder.onerror = () => {
        this.cleanup();
        resolve(null);
      };
      try {
        recorder.stop();
      } catch {
        this.cleanup();
        resolve(null);
      }
    });
  }

  private cleanup() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
    this.chunks = [];
  }
}
