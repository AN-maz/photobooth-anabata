import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RefreshCw, Sparkles, Timer, Bot, Video, Volume2, VolumeX, Check, RotateCcw, Camera } from "lucide-react";
import { Button } from "../ui/Button.jsx";
import { Mascot } from "../ui/Mascot.jsx";
import { useCameraStream } from "./useCameraStream";
import { CAMERA_EFFECTS, DEFAULT_EFFECT_ID, getEffect } from "../../lib/camera/effects";
import { createFrameRenderer } from "../../lib/camera/renderer";
import { canRecordCanvas } from "../../lib/camera/recorder";
import { TimelapseRecorder } from "../../lib/camera/timelapse";
import { MotionDetector } from "../../lib/camera/motion";
import { isSoundOn, playSound, setSoundOn, subscribeSound } from "../../lib/booth/sounds";

// Ported from the LazyDazy booth. Capture logic (render loop, countdown,
// review, motion shutter, session timelapse) is unchanged; the Neo-Brutalist
// cam-* CSS classes were replaced with Anabata dark-cosmic Tailwind styling.

const TIMER_OPTIONS = [0, 3, 5, 10];

const SENSITIVITY = [
  { id: "low", label: "Rendah" },
  { id: "normal", label: "Normal" },
  { id: "high", label: "Tinggi" },
];

/** How long the polaroid freeze plays in the timelapse before review. */
const SHOT_FREEZE_MS = 1100;
const MOTION_SAMPLE_MS = 100;
/** After this long without frames, tell the user what's probably blocking the camera. */
const SLOW_CAMERA_MS = 8000;
const JPEG_QUALITY = 0.95;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const subscribeNoop = () => () => {};

const CHIP_ACTIVE = "border-gold-300/70 bg-gold-300/15 text-gold-300";
const CHIP_IDLE = "border-white/15 bg-white/5 text-paper/80 hover:border-gold-300/40 hover:text-gold-300";

export function WebcamCapture({ onCapture, stopAfterCapture = false, shotLabel, onSessionVideo }) {
  const [finished, setFinished] = useState(false);
  const { videoRef, ready, error, retry } = useCameraStream(!finished);

  const hostRef = useRef(null);
  const rendererRef = useRef(null);
  const sessionRef = useRef(null);
  const motionRef = useRef(null);
  const countdownTimerRef = useRef(null);
  const startTimeRef = useRef(0);
  const mountedRef = useRef(true);

  const [timer, setTimer] = useState(3);
  const [countdown, setCountdown] = useState(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  /** Shot waiting for the user to keep or retake it. */
  const [pending, setPending] = useState(null);
  const [effectId, setEffectId] = useState(DEFAULT_EFFECT_ID);
  const [showEffects, setShowEffects] = useState(false);
  const [supportsEffects, setSupportsEffects] = useState(true);
  const [aiTracking, setAiTracking] = useState(false);
  const [sensitivity, setSensitivity] = useState("normal");
  const [motionLevel, setMotionLevel] = useState(0);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [recording, setRecording] = useState(false);
  const [slowCamera, setSlowCamera] = useState(false);

  const recordingSupported = useSyncExternalStore(subscribeNoop, canRecordCanvas, () => false);
  const soundOn = useSyncExternalStore(subscribeSound, isSoundOn, () => true);
  const recordSession = liveEnabled && recordingSupported;

  // Latest values for callbacks that outlive a render (rAF loop, timers).
  const effectRef = useRef(effectId);
  const onCaptureRef = useRef(onCapture);
  const onSessionVideoRef = useRef(onSessionVideo);
  const startCountdownRef = useRef(startCountdown);
  useEffect(() => {
    effectRef.current = effectId;
    onCaptureRef.current = onCapture;
    onSessionVideoRef.current = onSessionVideo;
    startCountdownRef.current = startCountdown;
  });

  const activeEffect = getEffect(effectId);
  const reviewing = pending !== null;
  const shutterLocked = !ready || countdown !== null || busy || finished || reviewing;
  const motionActive = ready && aiTracking && countdown === null && !busy && !finished && !reviewing;

  // ── Lifetime: tear down timers, recorder and GPU resources on unmount ──
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      sessionRef.current?.discard();
      sessionRef.current = null;
      rendererRef.current?.canvas.remove();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  // ── Camera taking too long (permission popup ignored, camera busy) ──
  useEffect(() => {
    if (ready || finished) return;
    const id = setTimeout(() => setSlowCamera(true), SLOW_CAMERA_MS);
    return () => {
      clearTimeout(id);
      setSlowCamera(false);
    };
  }, [ready, finished, error]);

  // ── Render loop: camera → effect → preview canvas (GPU) → timelapse ──
  useEffect(() => {
    if (!ready) return;
    let raf = 0;
    startTimeRef.current = performance.now();

    const ensureRenderer = () => {
      const current = rendererRef.current;
      if (current?.alive) return current;
      current?.canvas.remove();
      current?.dispose();
      const host = hostRef.current;
      if (!host) return null;
      const next = createFrameRenderer();
      Object.assign(next.canvas.style, {
        width: "100%",
        height: "100%",
        objectFit: "cover",
        display: "block",
      });
      host.appendChild(next.canvas);
      rendererRef.current = next;
      setSupportsEffects(next.supportsEffects);
      return next;
    };

    const loop = (now) => {
      const video = videoRef.current;
      try {
        const renderer = ensureRenderer();
        if (renderer && video) {
          renderer.render(video, effectRef.current, (now - startTimeRef.current) / 1000);
          const session = sessionRef.current;
          if (session?.active) session.draw(renderer.canvas);
        }
      } catch (err) {
        console.error("[camera] render failed:", err);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ready, videoRef]);

  // ── Hands-free shutter ──
  useEffect(() => {
    if (!motionActive) {
      motionRef.current?.reset();
      return;
    }
    motionRef.current ??= new MotionDetector();
    const detector = motionRef.current;
    detector.sensitivity = sensitivity;
    const id = setInterval(() => {
      const video = videoRef.current;
      if (!video) return;
      const { level, triggered } = detector.sample(video);
      setMotionLevel(level);
      if (triggered) startCountdownRef.current();
    }, MOTION_SAMPLE_MS);
    return () => clearInterval(id);
  }, [motionActive, sensitivity, videoRef]);

  /** Starts or resumes the timelapse for this shot. */
  function startSessionRecording() {
    const renderer = rendererRef.current;
    if (!recordSession || !renderer) return;
    sessionRef.current ??= new TimelapseRecorder();
    const session = sessionRef.current;
    session.label = shotLabel ?? "";
    session.start(renderer.canvas);
    setRecording(true);
  }

  async function capture() {
    const renderer = rendererRef.current;
    const video = videoRef.current;
    if (!renderer || !video) return;

    setBusy(true);
    motionRef.current?.cooldown();

    // Render a fresh frame and read it back immediately → photo == preview.
    renderer.render(video, effectRef.current, (performance.now() - startTimeRef.current) / 1000);
    const photo = renderer.canvas.toDataURL("image/jpeg", JPEG_QUALITY);

    playSound("shutter");
    setFlash(true);
    setTimeout(() => mountedRef.current && setFlash(false), 160);
    setPending(photo);

    const session = sessionRef.current;
    if (session?.active) {
      session.countdown = null;
      session.flash();
      session.showShot(photo);
      // Let the polaroid play in the video, then pause it during review.
      await sleep(SHOT_FREEZE_MS);
      session.pause();
    }
    if (mountedRef.current) setBusy(false);
  }

  async function keepShot() {
    if (!pending || busy) return;
    const photo = pending;
    playSound("confirm");
    if (stopAfterCapture) {
      // Hand the timelapse over and move on: it renders in the background
      // (no camera needed) while the user edits the strip.
      const session = sessionRef.current;
      sessionRef.current = null;
      setRecording(false);
      if (session?.hasFootage && onSessionVideoRef.current) {
        onSessionVideoRef.current((onProgress) => session.finish(onProgress));
      } else {
        session?.discard();
      }
      setFinished(true); // releases the camera; the kept shot stays visible
    } else {
      setPending(null);
    }
    onCaptureRef.current(photo);
  }

  function retakeShot() {
    if (busy) return;
    playSound("retake");
    setPending(null);
  }

  // Keyboard: Space/Enter = shoot or keep, Backspace/R = retake.
  const keepShotRef = useRef(keepShot);
  const retakeShotRef = useRef(retakeShot);
  useEffect(() => {
    keepShotRef.current = keepShot;
    retakeShotRef.current = retakeShot;
  });
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === " " || e.key === "Enter") {
        if (t?.tagName === "BUTTON") return; // let the focused button handle it
        e.preventDefault();
        if (reviewing) void keepShotRef.current();
        else startCountdownRef.current();
      } else if (reviewing && (e.key === "Backspace" || e.key.toLowerCase() === "r")) {
        e.preventDefault();
        retakeShotRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reviewing]);

  function startCountdown() {
    if (shutterLocked) return;
    startSessionRecording();

    if (timer === 0) {
      void capture();
      return;
    }

    let remaining = timer;
    setCountdown(remaining);
    if (sessionRef.current) sessionRef.current.countdown = remaining;
    playSound(remaining === 1 ? "final" : "tick");

    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setCountdown(remaining);
        if (sessionRef.current) sessionRef.current.countdown = remaining;
        playSound(remaining === 1 ? "final" : "tick");
        return;
      }
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdown(null);
      void capture();
    }, 1000);
  }

  function cycleTimer() {
    const next = TIMER_OPTIONS[(TIMER_OPTIONS.indexOf(timer) + 1) % TIMER_OPTIONS.length];
    playSound("select");
    setTimer(next);
  }

  if (error) {
    return (
      <div className="card-surface p-8 text-center glow-gold">
        <Mascot pose={2} size={96} className="mx-auto mb-3" />
        <p className="mb-4 text-sm text-paper/60">{error}</p>
        <Button variant="primary" onClick={retry}>
          <RefreshCw size={14} /> Coba Lagi
        </Button>
      </div>
    );
  }

  return (
    <div>
      {/* ── Stage ── */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-gold-300/25 bg-night-900 shadow-[0_0_40px_rgba(134,65,145,0.4)]">
        {/* Source only — the visible preview is the renderer's canvas. Kept in
            layout (not display:none) so mobile browsers keep decoding frames. */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0 }}
        />
        <div ref={hostRef} style={{ position: "absolute", inset: 0, zIndex: 1 }} />

        {!ready && !finished && (
          <div className="absolute inset-0 z-[3] flex flex-col items-center justify-center gap-2.5 bg-night-900/80">
            <Mascot pose={1} size={96} />
            <span className="font-display text-xs font-bold uppercase tracking-widest text-gold-300/80">
              Menyalakan kamera…
            </span>
            {slowCamera && (
              <div className="max-w-[300px] px-4 text-center">
                <p className="mb-2 text-xs leading-relaxed text-paper/70">
                  Kamera belum nyala. Cek popup izin kamera di browser, atau tutup aplikasi lain yang memakai kamera.
                </p>
                <Button variant="primary" size="sm" onClick={retry}>
                  <RefreshCw size={14} /> Coba Lagi
                </Button>
              </div>
            )}
          </div>
        )}

        {ready && !pending && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-6 z-[2] rounded-xl border-2 border-gold-300/30"
            style={{ boxShadow: "inset 0 0 0 1px rgba(240,222,114,0.12)" }}
          />
        )}

        {pending && (
          <img src={pending} alt="Hasil foto" className="absolute inset-0 z-[4] h-full w-full object-cover" />
        )}

        {effectId !== DEFAULT_EFFECT_ID && !pending && (
          <div className="absolute bottom-2.5 left-2.5 z-[4] rounded-full border border-gold-300/30 bg-night-900/80 px-3 py-1 text-xs text-gold-300 backdrop-blur">
            <span>{activeEffect.icon}</span> {activeEffect.name}
          </div>
        )}

        {recording && !finished && (
          <div
            aria-live="polite"
            className="absolute right-2.5 top-2.5 z-[4] flex items-center gap-1.5 rounded-full border border-ember-500/50 bg-night-900/80 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-paper"
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-ember-500" />
            {reviewing && !busy ? "JEDA" : "REC"}
          </div>
        )}

        {aiTracking && !pending && countdown === null && (
          <div className="absolute bottom-2.5 left-2.5 right-2.5 z-[4] flex items-center gap-2 rounded-full bg-night-900/70 px-3 py-1.5 backdrop-blur">
            <Bot size={14} className="text-gold-400" />
            <span className="flex-1 text-[11px] text-paper/80">Lambaikan tangan untuk memotret</span>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-gold-400 to-gold-300 transition-[width] duration-100"
                style={{ width: `${motionActive ? motionLevel : 0}%` }}
              />
            </div>
          </div>
        )}

        {reviewing && !busy && (
          <div className="absolute left-1/2 top-4 z-[4] -translate-x-1/2 rounded-full border border-gold-300/40 bg-night-900/85 px-4 py-1.5 text-xs font-semibold text-gold-300 backdrop-blur">
            <Check size={12} className="mr-1 inline" /> {shotLabel ? `${shotLabel} — ` : ""}gimana hasilnya?
          </div>
        )}

        {flash && <div className="absolute inset-0 z-[5] bg-white" />}

        {countdown !== null && (
          <div className="absolute inset-0 z-[6] flex items-center justify-center bg-night-900/50">
            <span key={countdown} className="font-display text-[120px] font-bold text-gold-300 drop-shadow-[0_0_40px_rgba(242,184,92,0.8)]">
              {countdown}
            </span>
          </div>
        )}
      </div>

      {/* ── Main controls: always right under the camera ── */}
      {reviewing ? (
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Button variant="secondary" onClick={retakeShot} disabled={busy}>
            <RotateCcw size={14} /> Ulangi
          </Button>
          <Button variant="primary" onClick={() => void keepShot()} disabled={busy} autoFocus>
            <Check size={14} /> {busy ? "Menyimpan…" : stopAfterCapture ? "Pakai & Lanjut Edit →" : "Pakai Foto →"}
          </Button>
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-center gap-6">
          <button
            type="button"
            onClick={cycleTimer}
            disabled={countdown !== null}
            title="Ganti timer"
            className={`flex flex-col items-center gap-1 rounded-full border px-4 py-2 text-xs transition ${countdown !== null ? "opacity-40 " + CHIP_IDLE : CHIP_IDLE}`}
          >
            <Timer size={16} />
            <span>{timer === 0 ? "Instan" : `${timer}s`}</span>
          </button>

          <button
            type="button"
            onClick={startCountdown}
            disabled={shutterLocked}
            aria-label={timer === 0 ? "Ambil foto" : `Ambil foto dengan timer ${timer} detik`}
            className="glow-gold flex h-16 w-16 items-center justify-center rounded-full border-2 border-gold-300/60 bg-gradient-to-br from-gold-400 to-gold-500 text-night-900 transition hover:brightness-110 disabled:opacity-40"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-night-900/40 bg-night-900/10">
              {countdown !== null ? countdown : busy ? "…" : <Camera size={26} />}
            </span>
          </button>

          {supportsEffects ? (
            <button
              type="button"
              data-active={showEffects || undefined}
              onClick={() => setShowEffects((v) => !v)}
              aria-expanded={showEffects}
              className={`flex flex-col items-center gap-1 rounded-full border px-4 py-2 text-xs transition ${showEffects ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
              <Sparkles size={16} />
              <span>Efek</span>
            </button>
          ) : (
            <span className="w-16" />
          )}
        </div>
      )}

      {/* ── Effects (collapsible) ── */}
      {supportsEffects && showEffects && !reviewing && (
        <div role="listbox" aria-label="Efek kamera" className="mt-4 flex flex-wrap justify-center gap-2">
          {CAMERA_EFFECTS.map((fx) => (
            <button
              key={fx.id}
              type="button"
              role="option"
              aria-selected={effectId === fx.id}
              data-active={effectId === fx.id || undefined}
              onClick={() => {
                if (fx.id !== effectId) playSound("filter");
                setEffectId(fx.id);
              }}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${effectId === fx.id ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
              <span>{fx.icon}</span>
              <span>{fx.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* ── Toggles ── */}
      {!reviewing && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            data-active={aiTracking || undefined}
            onClick={() => {
              playSound(aiTracking ? "toggleOff" : "toggleOn");
              setAiTracking((v) => !v);
            }}
            title="Lambaikan tangan di depan kamera untuk memotret tanpa menyentuh tombol"
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${aiTracking ? CHIP_ACTIVE : CHIP_IDLE}`}
          >
            <Bot size={13} /> AI Motion {aiTracking ? "ON" : "OFF"}
          </button>
          {aiTracking && (
            <button
              type="button"
              onClick={() => {
                const i = SENSITIVITY.findIndex((s) => s.id === sensitivity);
                setSensitivity(SENSITIVITY[(i + 1) % SENSITIVITY.length].id);
                playSound("select");
              }}
              title="Sensitivitas deteksi lambaian"
              className={`rounded-full border px-3 py-1.5 text-xs transition ${CHIP_IDLE}`}
            >
              Sensitivitas: {SENSITIVITY.find((s) => s.id === sensitivity)?.label}
            </button>
          )}
          {recordingSupported && (
            <button
              type="button"
              data-active={liveEnabled || undefined}
              onClick={() => {
                playSound(liveEnabled ? "toggleOff" : "toggleOn");
                setLiveEnabled((v) => !v);
              }}
              disabled={countdown !== null || busy || recording}
              title="Rekam timelapse sesi foto dari awal sampai akhir"
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition disabled:opacity-40 ${liveEnabled ? CHIP_ACTIVE : CHIP_IDLE}`}
            >
              <Video size={13} /> Timelapse {liveEnabled ? "ON" : "OFF"}
            </button>
          )}
          <button
            type="button"
            data-active={soundOn || undefined}
            onClick={() => setSoundOn(!soundOn)}
            title="Suara countdown & shutter"
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${soundOn ? CHIP_ACTIVE : CHIP_IDLE}`}
          >
            {soundOn ? <Volume2 size={13} /> : <VolumeX size={13} />} Suara
          </button>
        </div>
      )}
    </div>
  );
}
