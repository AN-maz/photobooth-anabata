import type { LiveClip } from "../camera/recorder";
import type { PhotoAdjust } from "../strip/canvas";

// Booth state machine: types, initial state and constants. Pure data — no React.
// Simplified port from the LazyDazy booth: no checkout / payment / voucher /
// server upload — the Anabata booth is free or paid offline at the stand, and
// the strip is delivered via direct download / Web Share.

export type CaptureMode = "webcam" | "upload";

export type PhotoLayout = 2 | 3 | 4;
export type BoothStep = "frame" | "capture" | "edit" | "done";

export interface Frame {
  id: string;
  name: string;
  category: string;
  /** Public path to the frame image (e.g. /frames/the-1975.png). */
  imagePath: string;
  description: string;
  photoCount?: number | null;
}

export interface BoothState {
  step: BoothStep;
  photoLayout: PhotoLayout;
  selectedFrame: Frame | null;
  photos: string[];
  /** Per-photo zoom/pan set in the edit step (index = slot). Cleared whenever photos are retaken. */
  adjust: PhotoAdjust[];
  /** Timelapse of the capture session (null = none / not ready / not supported). */
  sessionVideo: LiveClip | null;
  videoStatus: "none" | "rendering" | "ready" | "failed";
  currentPhotoIndex: number;
  /** Per-photo retakes used in the edit step (changing frame / retaking all does not reset it). */
  retakesUsed: number;
  captureMode: CaptureMode;
  grayscale: boolean;
  strip: string | null;
}

export const INITIAL_STATE: BoothState = {
  step: "frame",
  photoLayout: 3,
  selectedFrame: null,
  photos: [],
  adjust: [],
  sessionVideo: null,
  videoStatus: "none",
  currentPhotoIndex: 0,
  retakesUsed: 0,
  captureMode: "webcam",
  grayscale: false,
  strip: null,
};

/** Per-photo retakes allowed in the edit step, so one session can't hog the booth. */
export const MAX_RETAKES = 3;

export const STEP_LABELS: Record<BoothStep, string> = {
  frame: "Frame",
  capture: "Foto",
  edit: "Edit",
  done: "Selesai",
};

export const STEP_ORDER: BoothStep[] = ["frame", "capture", "edit", "done"];

// Layout the booth uses when a frame doesn't declare its own photoCount.
// Fallback to the most-recommended layout.
export const DEFAULT_LAYOUT: PhotoLayout = 3;
