/**
 * Lightweight motion detector for the hands-free shutter: compares tiny
 * (64×48) grayscale snapshots of the camera. One reusable canvas, read with
 * `willReadFrequently` so the browser keeps it on the CPU (no GPU readback
 * stalls), plus a cooldown so one wave can't fire a burst of captures.
 *
 * Only a hand WAVE should fire, not the person shifting on their seat:
 *  - a wave changes a small part of the frame and swings back and forth, so the
 *    centre of the changed pixels reverses direction several times per second;
 *  - a body/head movement changes a large area and mostly goes one way.
 * So a sample fires only when (1) the changed area is hand-sized, (2) enough
 * "energy" has built up over a few samples and (3) the motion reversed
 * direction at least MIN_REVERSALS times recently. Whole-frame changes
 * (auto exposure, light switch) are ignored as before.
 */

const W = 64;
const H = 48;
const PIXEL_THRESHOLD = 16; // per-pixel luminance change that counts as motion
const NOISE_RATIO = 0.012; // below this a sample is sensor noise
const EXPOSURE_RATIO = 0.55; // whole-frame change = auto exposure/light switch, not a wave
const DECAY = 0.6; // energy kept from the previous sample
const MIN_ACTIVE_SAMPLES = 3; // consecutive samples with motion before firing
const TRACK_LEN = 12; // samples of motion kept to count direction reversals (~1.2 s at 100 ms)
const MIN_STEP = 0.02; // centroid must move this much (fraction of the frame) to count as a direction
const MIN_REVERSALS = 2; // back-forth-back = a wave; a lean or a shift reverses 0–1 times
const IDLE_RESET = 3; // quiet samples after which the track is forgotten

export type MotionSensitivity = "low" | "normal" | "high";

/** Energy needed to fire. Steady waving covering ~4% of the frame settles at ~0.1. */
const TRIGGER: Record<MotionSensitivity, number> = {
  high: 0.06,
  normal: 0.1,
  low: 0.18,
};

/** Changed-area ceiling: above this it is a body / head / passer-by, not a hand. */
const HAND_MAX_RATIO: Record<MotionSensitivity, number> = {
  high: 0.2,
  normal: 0.15,
  low: 0.11,
};

/** Number of direction changes in a path of coordinates (ignoring moves smaller than MIN_STEP). */
function reversals(path: number[]): number {
  let count = 0;
  let dir = 0;
  let last = path[0];
  for (let i = 1; i < path.length; i++) {
    const d = path[i] - last;
    if (Math.abs(d) < MIN_STEP) continue;
    const s = Math.sign(d);
    if (dir !== 0 && s !== dir) count++;
    dir = s;
    last = path[i];
  }
  return count;
}

export interface MotionResult {
  /** 0–100; 100 = fires. Stays low for motion that is not a wave. */
  level: number;
  triggered: boolean;
}

export class MotionDetector {
  private ctx: CanvasRenderingContext2D | null = null;
  private prev: Uint8Array | null = null;
  private energy = 0;
  private active = 0;
  private idle = 0;
  private trackX: number[] = [];
  private trackY: number[] = [];
  private cooldownUntil = 0;
  sensitivity: MotionSensitivity = "normal";

  constructor(private cooldownMs = 2500) {}

  reset(): void {
    this.prev = null;
    this.energy = 0;
    this.active = 0;
    this.idle = 0;
    this.trackX = [];
    this.trackY = [];
  }

  /** Blocks triggering for the cooldown window (call after each capture). */
  cooldown(): void {
    this.cooldownUntil = performance.now() + this.cooldownMs;
    this.reset();
  }

  /** Samples one video frame (browser only). */
  sample(video: HTMLVideoElement): MotionResult {
    if (video.readyState < 2) return { level: 0, triggered: false };
    if (!this.ctx) {
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      this.ctx = canvas.getContext("2d", { willReadFrequently: true });
    }
    if (!this.ctx) return { level: 0, triggered: false };

    this.ctx.drawImage(video, 0, 0, W, H);
    const rgba = this.ctx.getImageData(0, 0, W, H).data;
    const lum = new Uint8Array(W * H);
    for (let i = 0, p = 0; p < lum.length; i += 4, p++) {
      lum[p] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    }
    return this.step(lum);
  }

  /** Processes one W×H luminance frame. Separate from `sample` so it runs (and is tested) without a DOM. */
  step(lum: Uint8Array): MotionResult {
    const prev = this.prev;
    this.prev = lum;
    if (!prev) return { level: 0, triggered: false };

    // Upper part of the frame (raised hand / wave) counts more than the body.
    let weighted = 0;
    let total = 0;
    let n = 0;
    let sx = 0;
    let sy = 0;
    for (let y = 0; y < H; y++) {
      const weight = y < H * 0.7 ? 1.5 : 0.6;
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        total += weight;
        if (Math.abs(lum[p] - prev[p]) > PIXEL_THRESHOLD) {
          weighted += weight;
          n++;
          sx += x;
          sy += y;
        }
      }
    }
    const ratio = weighted / total;

    if (ratio > EXPOSURE_RATIO) {
      // The whole picture changed at once: lighting, not a hand.
      this.energy = 0;
      this.active = 0;
      this.trackX = [];
      this.trackY = [];
      return { level: 0, triggered: false };
    }

    if (ratio > HAND_MAX_RATIO[this.sensitivity]) {
      // Too much of the frame moved for a hand: body, head or someone walking by. Forget it.
      this.energy *= DECAY;
      this.active = 0;
      this.idle = 0;
      this.trackX = [];
      this.trackY = [];
      return { level: Math.min(30, Math.round((this.energy / TRIGGER[this.sensitivity]) * 100)), triggered: false };
    }

    const moving = ratio > NOISE_RATIO;
    this.active = moving ? this.active + 1 : 0;
    this.energy = this.energy * DECAY + (moving ? ratio : 0);

    if (moving) {
      this.idle = 0;
      this.trackX.push(sx / n / W);
      this.trackY.push(sy / n / H);
      if (this.trackX.length > TRACK_LEN) {
        this.trackX.shift();
        this.trackY.shift();
      }
    } else if (++this.idle >= IDLE_RESET) {
      this.trackX = [];
      this.trackY = [];
    }

    const swings = Math.max(reversals(this.trackX), reversals(this.trackY));
    const trigger = TRIGGER[this.sensitivity];
    // The meter only fills as far as the motion looks like a wave: 0 swings ≈ 30%, 1 ≈ 65%, 2+ = 100%.
    const waveShare = Math.min(1, 0.3 + (0.7 * Math.min(swings, MIN_REVERSALS)) / MIN_REVERSALS);
    const level = Math.min(100, Math.round((this.energy / trigger) * 100 * waveShare));

    if (performance.now() < this.cooldownUntil) return { level, triggered: false };

    if (this.energy >= trigger && this.active >= MIN_ACTIVE_SAMPLES && swings >= MIN_REVERSALS) {
      this.cooldown();
      return { level: 100, triggered: true };
    }
    return { level, triggered: false };
  }
}
