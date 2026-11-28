/**
 * Booth sound effects (LazyDazy sound pack). Sounds only play in response to a
 * real action; the on/off preference is per browser.
 */

const FILES = {
  tick: "/sounds/countdown_tick.wav",
  final: "/sounds/countdown_final.wav",
  shutter: "/sounds/camera_shutter.wav",
  confetti: "/sounds/confetti_pop.wav",
  confirm: "/sounds/ui_confirm.wav",
  error: "/sounds/ui_error.wav",
  select: "/sounds/ui_select.wav",
  toggleOn: "/sounds/ui_toggle_on.wav",
  toggleOff: "/sounds/ui_toggle_off.wav",
  retake: "/sounds/retake.wav",
  downloaded: "/sounds/download_success.wav",
  uploaded: "/sounds/upload_success.wav",
  frame: "/sounds/frame_switch.wav",
  filter: "/sounds/filter_apply.wav",
  timerStart: "/sounds/timer_start.wav",
  printed: "/sounds/print_pop.wav",
  sparkle: "/sounds/sparkle.wav",
  heart: "/sounds/heart_pop.wav",
} as const;

export type SoundName = keyof typeof FILES;

const STORAGE_KEY = "lazydazy:sound";
const cache = new Map<SoundName, HTMLAudioElement>();
const listeners = new Set<() => void>();

export function isSoundOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Storage blocked (private mode) — preference just won't persist.
  }
  listeners.forEach((fn) => fn());
}

/** For useSyncExternalStore. */
export function subscribeSound(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function playSound(name: SoundName): void {
  if (typeof window === "undefined" || !isSoundOn()) return;
  let audio = cache.get(name);
  if (!audio) {
    audio = new Audio(FILES[name]);
    audio.preload = "auto";
    cache.set(name, audio);
  }
  audio.currentTime = 0;
  // Autoplay policy or unsupported codec → stay silent, never break the flow.
  audio.play().catch(() => undefined);
}
