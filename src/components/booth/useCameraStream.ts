import { useCallback, useEffect, useRef, useState } from "react";
import { registerStream, unregisterStream } from "../../lib/camera/stream-registry";

const CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: "user",
    width: { ideal: 1920 },
    height: { ideal: 1440 },
    aspectRatio: { ideal: 4 / 3 },
  },
  audio: false,
};

function stopStream(stream: MediaStream | null) {
  if (!stream) return;
  unregisterStream(stream);
  stream.getTracks().forEach((t) => {
    try { t.stop(); } catch {}
  });
}

/**
 * Owns the webcam MediaStream for a <video> while `enabled`. Releases the camera when the page
 * is hidden (so the OS camera light goes off) and re-acquires it when the page
 * becomes visible again — previously the preview stayed frozen after switching
 * apps.
 */
export function useCameraStream(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState(0);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!enabled || hidden) return;
    let aborted = false;
    const video = videoRef.current;

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
        if (aborted) {
          stopStream(stream);
          return;
        }
        streamRef.current = stream;
        registerStream(stream);
        if (!video) return;
        video.srcObject = stream;
        const markReady = () => {
          if (!aborted) setReady(true);
        };
        video.onloadeddata = markReady;
        // iOS sometimes needs an explicit play() even with autoPlay.
        video.play().catch(() => undefined);
        if (video.readyState >= 2) markReady();
      } catch (err) {
        if (aborted) return;
        const name = err instanceof DOMException ? err.name : "";
        setError(
          name === "NotAllowedError"
            ? "Akses kamera ditolak. Izinkan kamera di pengaturan browser, atau upload foto dari galeri."
            : name === "NotReadableError"
              ? "Kamera sedang dipakai aplikasi lain. Tutup aplikasi tersebut lalu coba lagi."
              : "Kamera tidak tersedia. Pastikan browser punya izin akses kamera, atau upload foto dari galeri.",
        );
      }
    })();

    return () => {
      aborted = true;
      stopStream(streamRef.current);
      streamRef.current = null;
      if (video) {
        video.onloadeddata = null;
        try { video.pause(); } catch {}
        video.srcObject = null;
      }
      setReady(false);
    };
  }, [enabled, hidden, session]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    const onPageHide = () => setHidden(true);
    const onPageShow = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  const retry = useCallback(() => {
    setError(null);
    setSession((s) => s + 1);
  }, []);

  return { videoRef, ready, error, retry };
}
