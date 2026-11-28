import { useState, useCallback, useEffect, useRef } from "react";
import {
  Camera,
  ImageUp,
  Palette,
  CircleDashed,
  Download,
  Check,
  RotateCcw,
  ChevronLeft,
  Sparkles,
  Move,
  Copy,
  Share2,
  RefreshCw,
} from "lucide-react";
import { Button } from "../components/ui/Button.jsx";
import { Card } from "../components/ui/Card.jsx";
import { Mascot } from "../components/ui/Mascot.jsx";
import { WebcamCapture } from "../components/booth/WebcamCapture.jsx";
import { PhotoUpload } from "../components/booth/PhotoUpload.jsx";
import { StripCanvas } from "../components/booth/StripCanvas.jsx";
import { PhotoAdjustDialog } from "../components/booth/PhotoAdjustDialog.jsx";
import { LiveStripPanel } from "../components/booth/LiveStripPanel.jsx";
import { BoothDialog } from "../components/booth/BoothDialog.jsx";
import { preloadFrame } from "../lib/strip/canvas";
import { saveBlob, dataUrlToBlob } from "../lib/strip/download";
import { canShareBlob, shareBlob } from "../lib/strip/share";
import { stopAllStreams } from "../lib/camera/stream-registry";
import { playSound } from "../lib/booth/sounds";
import { pickCaption } from "../lib/booth/captions";
import {
  INITIAL_STATE,
  MAX_RETAKES,
  STEP_ORDER,
  DEFAULT_LAYOUT,
} from "../lib/booth/state";

// Anabata booth — no backend. Free (or paid offline at the stand) flow:
// frame → capture → edit → done, with direct download / Web Share at the end.
// All the LazyDazy checkout / QRIS / voucher / server-upload logic was dropped.

// Static frame catalog (local files in /public/frames). A frame designed for
// N slots always uses layout N; frames without photoCount use DEFAULT_LAYOUT.
const BOOTH_FRAMES = [
  {
    id: "the-1975",
    name: "The 1975",
    category: "estetik",
    imagePath: "/frames/the-1975.png",
    description: "Strip klasik 3 foto dengan bingkai hitam ala poster konser.",
    photoCount: 3,
  },
];

const STEP_LABELS = { frame: "Frame", capture: "Foto", edit: "Edit", done: "Selesai" };

function StepIndicator({ stepIndex }) {
  return (
    <div className="flex items-center gap-2">
      {STEP_ORDER.map((s, i) => (
        <span
          key={s}
          className={`h-1.5 rounded-full transition-all ${
            i < stepIndex ? "w-6 bg-gold-400" : i === stepIndex ? "w-10 bg-gold-300 glow-gold" : "w-6 bg-white/15"
          }`}
          title={STEP_LABELS[s]}
        />
      ))}
    </div>
  );
}

function PageHeader({ onBack, stepIndex, title, subtitle, className = "" }) {
  return (
    <div className={`mb-6 flex flex-wrap items-center justify-between gap-4 ${className}`}>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Kembali"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-gold-300/30 bg-night-800/60 text-gold-300 transition hover:border-gold-300/60 hover:bg-gold-300/10"
        >
          <ChevronLeft size={18} />
        </button>
        <div>
          <h1 className="font-display text-2xl font-bold text-paper md:text-3xl">{title}</h1>
          {subtitle && <p className="mt-0.5 max-w-xl text-sm text-paper/50">{subtitle}</p>}
        </div>
      </div>
      <StepIndicator stepIndex={stepIndex} />
    </div>
  );
}

export default function Booth() {
  const [state, setState] = useState(INITIAL_STATE);
  const [dialog, setDialog] = useState(null);

  // ─── Session timelapse ───
  const [adjustIndex, setAdjustIndex] = useState(null);
  const [scene, setScene] = useState(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const videoClaimedRef = useRef(false);
  const videoJobRef = useRef(0);

  // ─── Caption for the finished strip ───
  const [caption, setCaption] = useState(null);
  const [captionCopied, setCaptionCopied] = useState(false);

  const set = useCallback((patch) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  // Hard kill switch: whenever we leave the capture step (or unmount the whole
  // booth), forcibly stop any active camera stream.
  useEffect(() => {
    if (state.step !== "capture") stopAllStreams();
    return () => stopAllStreams();
  }, [state.step]);

  const stepIndex = STEP_ORDER.indexOf(state.step);

  // ─── handlers ────────────────────────────────────────────────

  function selectFrame(frame) {
    playSound("frame");
    const layout = frame.photoCount ?? DEFAULT_LAYOUT;
    // Warm frame image + slot detection while the user is still taking photos.
    preloadFrame(frame.imagePath, layout);
    set({
      selectedFrame: frame,
      photoLayout: layout,
      step: "capture",
      photos: [],
      adjust: [],
      ...freshVideo(),
      currentPhotoIndex: 0,
      strip: null,
    });
  }

  function skipFrame() {
    set({
      selectedFrame: null,
      photoLayout: DEFAULT_LAYOUT,
      step: "capture",
      photos: [],
      adjust: [],
      ...freshVideo(),
      currentPhotoIndex: 0,
      strip: null,
    });
  }

  // Inserts at currentPhotoIndex, so a retake lands back in its own slot
  // (normal flow: currentPhotoIndex === photos.length → append).
  const handleCapture = useCallback((photo) => {
    setState((prev) => {
      const index = Math.min(prev.currentPhotoIndex, prev.photos.length);
      const photos = [...prev.photos];
      photos.splice(index, 0, photo);
      if (photos.length >= prev.photoLayout) {
        return { ...prev, photos, currentPhotoIndex: prev.photoLayout - 1, step: "edit" };
      }
      return { ...prev, photos, currentPhotoIndex: photos.length };
    });
  }, []);

  /** Forget any timelapse (new frame / photos thrown away / new session). */
  function freshVideo() {
    videoClaimedRef.current = false;
    videoJobRef.current += 1; // a render still running for the old photos is ignored
    setVideoProgress(0);
    return { sessionVideo: null, videoStatus: "none" };
  }

  function handleSessionVideo(render) {
    if (videoClaimedRef.current) return;
    videoClaimedRef.current = true;
    const job = ++videoJobRef.current;
    setVideoProgress(0);
    setState((prev) => ({ ...prev, videoStatus: "rendering" }));
    render((f) => {
      if (job === videoJobRef.current) setVideoProgress(f);
    })
      .catch(() => null)
      .then((clip) => {
        if (job !== videoJobRef.current) return;
        setState((prev) => ({ ...prev, sessionVideo: clip, videoStatus: clip ? "ready" : "failed" }));
      });
  }

  function retakePhoto(index) {
    if (state.retakesUsed >= MAX_RETAKES) return;
    const photos = [...state.photos];
    photos.splice(index, 1);
    const adjust = [...state.adjust];
    delete adjust[index]; // the new shot starts centred
    set({ photos, adjust, currentPhotoIndex: index, retakesUsed: state.retakesUsed + 1, step: "capture" });
  }

  // Swap two photos (and their zoom/pan). The old strip is dropped so
  // "Simpan" waits for the re-render instead of exporting the old order.
  function swapPhotos(a, b) {
    if (a === b || !state.photos[a] || !state.photos[b]) return;
    const photos = [...state.photos];
    [photos[a], photos[b]] = [photos[b], photos[a]];
    const adjust = [...state.adjust];
    [adjust[a], adjust[b]] = [adjust[b], adjust[a]];
    set({ photos, adjust, strip: null });
  }

  const handleStripReady = useCallback((dataUrl) => {
    set({ strip: dataUrl });
  }, [set]);

  /** Starts a brand-new session back at the frame picker. */
  function resetBooth() {
    freshVideo();
    setState(INITIAL_STATE);
    setCaption(null);
    setCaptionCopied(false);
  }

  function downloadStrip() {
    if (!state.strip) return;
    // Big data: URLs in an <a download> fail on iOS Safari; save a Blob instead.
    saveBlob(dataUrlToBlob(state.strip), `anabata-strip-${Date.now()}.jpg`);
    playSound("downloaded");
  }

  async function shareStrip() {
    if (!state.strip) return;
    try {
      const blob = dataUrlToBlob(state.strip);
      const result = await shareBlob(blob, `anabata-strip-${Date.now()}.jpg`, "Anabata Photobooth");
      if (result.outcome === "downloaded") {
        downloadStrip();
      } else if (result.outcome === "shared") {
        playSound("confirm");
      }
    } catch (err) {
      console.error("[strip share]", err);
    }
  }

  // Caption for the finished strip (local pool).
  useEffect(() => {
    if (state.step === "done" && !caption) setCaption(pickCaption());
  }, [state.step, caption]);

  // Each step is a new screen: start it at the top.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [state.step]);

  // Celebrate once when the session reaches the done step.
  useEffect(() => {
    if (state.step === "done") playSound("confetti");
  }, [state.step]);

  // ─── Navigation: back button rules ─────────────────────────────
  // The booth is one page, so without this the browser back button (or a
  // swipe-back on phones) would drop the session and leave the booth.
  const closeDialog = useCallback(() => setDialog(null), []);
  const discardPhotos = () => ({ photos: [], adjust: [], currentPhotoIndex: 0, strip: null, ...freshVideo() });

  function leaveBooth() {
    window.location.href = "/";
  }

  function handleBack() {
    const stay = { label: "", variant: "primary", onClick: () => undefined };
    switch (state.step) {
      case "frame":
        setDialog({
          title: "Keluar dari sesi?",
          message: "Kalau keluar sekarang, sesi foto ini dimulai dari awal lagi.",
          mascot: 2,
          actions: [
            { ...stay, label: "Lanjut pilih frame" },
            { label: "Keluar sesi", variant: "ember", onClick: () => leaveBooth() },
          ],
        });
        return;
      case "capture":
        if (state.photos.length === 0) {
          set({ step: "frame" });
          return;
        }
        setDialog({
          title: "Balik ke pilih frame?",
          message: `${state.photos.length} foto yang sudah diambil akan dihapus.`,
          mascot: 2,
          actions: [
            { ...stay, label: "Lanjut foto" },
            { label: "Ganti frame", variant: "ember", onClick: () => set({ step: "frame", ...discardPhotos() }) },
          ],
        });
        return;
      case "edit":
        setDialog({
          title: "Mau ubah apa?",
          message: "Mau ganti satu foto saja? Pakai tombol Ulang di daftar foto.",
          mascot: 2,
          actions: [
            { ...stay, label: "Lanjut edit" },
            { label: "Ulang semua foto", onClick: () => set({ step: "capture", ...discardPhotos() }) },
            { label: "Ganti frame", onClick: () => set({ step: "frame", ...discardPhotos() }) },
          ],
        });
        return;
      case "done":
        setDialog({
          title: "Sesi sudah selesai",
          message: "Download atau bagikan strip fotomu dulu ya. Sesi baru mulai dari pilih frame.",
          mascot: 1,
          actions: [
            { ...stay, label: "Tetap di sini" },
            { label: "Sesi baru", onClick: resetBooth },
            { label: "Ke beranda", onClick: () => { resetBooth(); leaveBooth(); } },
          ],
        });
        return;
    }
  }

  // Browser back → handleBack. A duplicate history entry ("trap") sits on top
  // of the booth while there's something to protect; popping it runs our rules
  // and immediately re-arms it.
  const handleBackRef = useRef(handleBack);
  useEffect(() => {
    handleBackRef.current = handleBack;
  });
  const trapArmed = useRef(false);
  useEffect(() => {
    if (!trapArmed.current) {
      window.history.pushState(null, "", window.location.href);
      trapArmed.current = true;
    }
  }, [state.step]);
  useEffect(() => {
    const onPop = () => {
      if (!trapArmed.current) return; // not ours: let the browser leave
      window.history.pushState(null, "", window.location.href);
      handleBackRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Deep-link support: /booth?frame=<id> — preselects the frame once.
  const deepLinkAppliedRef = useRef(false);
  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    deepLinkAppliedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const frameId = params.get("frame");
    if (!frameId) return;
    const frame = BOOTH_FRAMES.find((f) => f.id === frameId);
    if (!frame) return;
    const layout = frame.photoCount ?? DEFAULT_LAYOUT;
    preloadFrame(frame.imagePath, layout);
    setState((prev) => ({ ...prev, selectedFrame: frame, photoLayout: layout }));
  }, []);

  const content = (() => {
    // ─── STEP: frame ──────────────────────────────────────────────
    if (state.step === "frame") {
      return (
        <div className="mx-auto w-full max-w-5xl px-5 py-8 md:px-8">
          <PageHeader
            onBack={handleBack}
            stepIndex={stepIndex}
            title="Pilih Frame"
            subtitle="Pilih bingkai untuk strip foto kamu, atau lewati kalau mau polos."
          />

          <div className="mb-5 flex justify-end">
            <Button variant="secondary" size="sm" onClick={skipFrame}>
              Tanpa Frame →
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {BOOTH_FRAMES.map((frame) => (
              <button
                key={frame.id}
                type="button"
                onClick={() => selectFrame(frame)}
                className="card-surface group overflow-hidden p-0 text-left transition hover:border-gold-300/50 hover:shadow-[0_0_32px_rgba(242,184,92,0.25)]"
              >
                <div className="flex aspect-[3/4] items-center justify-center bg-night-900/60 p-4">
                  <img
                    src={frame.imagePath}
                    alt={frame.name}
                    className="max-h-full max-w-full rounded-lg object-contain shadow-[0_0_24px_rgba(134,65,145,0.4)] transition group-hover:scale-[1.02]"
                  />
                </div>
                <div className="p-4">
                  <span className="mb-1.5 inline-block rounded-full border border-gold-300/40 bg-gold-300/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold-300">
                    {frame.photoCount ?? DEFAULT_LAYOUT} foto
                  </span>
                  <p className="font-display font-bold text-paper">{frame.name}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-paper/50">{frame.description}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    // ─── STEP: capture ────────────────────────────────────────────
    if (state.step === "capture") {
      const photosDone = state.photos.length;
      const total = state.photoLayout;
      // During a retake `photos` has a gap at currentPhotoIndex: later shots sit one index lower.
      const currentIndex = Math.min(state.currentPhotoIndex, photosDone);
      const currentSlot = currentIndex + 1;
      const photoAt = (slot) =>
        slot < currentIndex ? state.photos[slot] : slot > currentIndex ? state.photos[slot - 1] : undefined;

      return (
        <div className="mx-auto w-full max-w-6xl px-5 py-6 md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PageHeader
              onBack={handleBack}
              stepIndex={stepIndex}
              title={`Foto ${currentSlot} dari ${total}`}
              className="mb-0!"
            />
            <div className="mb-6 flex gap-1.5 rounded-full border border-gold-300/25 bg-night-800/60 p-1">
              {(["webcam", "upload"]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => set({ captureMode: m })}
                  className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    state.captureMode === m
                      ? "bg-gradient-to-r from-gold-400 to-gold-500 text-night-900"
                      : "text-paper/60 hover:text-gold-300"
                  }`}
                >
                  {m === "webcam" ? (
                    <>
                      <Camera size={14} /> Webcam
                    </>
                  ) : (
                    <>
                      <ImageUp size={14} /> Upload
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
            {/* Main capture */}
            <div>
              {state.captureMode === "webcam" ? (
                <WebcamCapture
                  onCapture={handleCapture}
                  onSessionVideo={handleSessionVideo}
                  stopAfterCapture={state.photos.length >= state.photoLayout - 1}
                  shotLabel={`Foto ${currentSlot} dari ${total}`}
                />
              ) : (
                <PhotoUpload onUpload={handleCapture} shotLabel={`Foto ${currentSlot} dari ${total}`} />
              )}

              <div
                className="mt-4 grid gap-2"
                style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
                aria-label={`${photosDone} dari ${total} foto sudah diambil`}
              >
                {Array.from({ length: total }).map((_, i) => {
                  const photo = photoAt(i);
                  const slotState = photo ? "done" : i === currentIndex ? "current" : "empty";
                  return (
                    <div
                      key={i}
                      className={`relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl border-2 transition ${
                        slotState === "done"
                          ? "border-gold-300/50"
                          : slotState === "current"
                            ? "border-gold-300 border-dashed bg-gold-300/5"
                            : "border-white/15 bg-night-800/40"
                      }`}
                    >
                      <span className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-night-900/80 text-[10px] font-bold text-gold-300">
                        {i + 1}
                      </span>
                      {photo ? (
                        <img src={photo} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
                      ) : slotState === "current" ? (
                        <Camera size={20} className="text-gold-300/60" />
                      ) : null}
                    </div>
                  );
                })}
              </div>
              {state.photos.length > 0 && (
                <p className="mt-2.5 text-center text-[11px] leading-relaxed text-paper/40">
                  Mau ganti salah satu? Bisa retake di step edit setelah semua foto selesai.
                </p>
              )}
            </div>

            {/* Sidebar */}
            <div className="space-y-3">
              <Card className="p-4!">
                <h5 className="mb-3 font-display text-xs font-bold uppercase tracking-wider text-gold-300">
                  Progress Foto
                </h5>
                <div className="flex flex-col gap-2">
                  {Array.from({ length: total }).map((_, i) => {
                    const done = !!photoAt(i);
                    const current = i === currentIndex;
                    return (
                      <div key={i} className="flex items-center gap-2.5">
                        <div
                          className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                            done
                              ? "border-gold-300 bg-gold-300 text-night-900"
                              : current
                                ? "border-gold-300/70 text-gold-300"
                                : "border-white/15 text-paper/40"
                          }`}
                        >
                          {done ? <Check size={14} /> : i + 1}
                        </div>
                        {done ? (
                          <img
                            src={photoAt(i)}
                            alt={`Foto ${i + 1}`}
                            className="h-9 w-12 rounded-md border border-gold-300/30 object-cover"
                          />
                        ) : (
                          <span className={`text-xs ${current ? "font-bold text-gold-300" : "text-paper/40"}`}>
                            {current ? "Sekarang" : "Belum"}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>

              {state.selectedFrame ? (
                <Card className="p-4!">
                  <h5 className="mb-2 font-display text-xs font-bold uppercase tracking-wider text-gold-300">
                    Frame Dipilih
                  </h5>
                  <div className="flex items-start gap-2.5">
                    <img
                      src={state.selectedFrame.imagePath}
                      alt={state.selectedFrame.name}
                      className="w-14 flex-shrink-0 rounded-md border border-gold-300/25"
                    />
                    <div>
                      <span className="mb-1 inline-block rounded-full border border-gold-300/40 bg-gold-300/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold-300">
                        {state.selectedFrame.category}
                      </span>
                      <p className="font-display text-sm font-bold text-paper">{state.selectedFrame.name}</p>
                    </div>
                  </div>
                </Card>
              ) : (
                <Card className="p-4!">
                  <p className="text-xs text-paper/50">Tanpa frame.</p>
                </Card>
              )}
            </div>
          </div>
        </div>
      );
    }

    // ─── STEP: edit ───────────────────────────────────────────────
    if (state.step === "edit") {
      return (
        <div className="mx-auto w-full max-w-6xl px-5 py-6 md:px-8">
          <PageHeader
            onBack={handleBack}
            stepIndex={stepIndex}
            title="Edit Strip Foto"
            subtitle="Toggle warna/grayscale, atur posisi foto, atau tahan lalu seret satu foto ke slot lain buat tukar posisi."
          />

          <div className="grid items-start gap-7 lg:grid-cols-[auto_minmax(0,1fr)]">
            <div className="flex justify-center">
              <StripCanvas
                photos={state.photos}
                frameSrc={state.selectedFrame?.imagePath ?? null}
                grayscale={state.grayscale}
                onStripReady={handleStripReady}
                watermark="Anabata"
                width={240}
                adjust={state.adjust}
                onSlotClick={setAdjustIndex}
                onSwap={swapPhotos}
                onScene={setScene}
              />
              {adjustIndex !== null && scene && (
                <PhotoAdjustDialog
                  scene={scene}
                  adjust={state.adjust}
                  startIndex={adjustIndex}
                  onDone={(adjust) => {
                    set({ adjust });
                    setAdjustIndex(null);
                  }}
                />
              )}
            </div>

            <div>
              <Card className="mb-3">
                <h4 className="mb-4 font-display text-base font-bold text-paper">Pengaturan Strip</h4>

                {/* Filter */}
                <div className="mb-5">
                  <label className="mb-2 block font-display text-xs font-bold uppercase tracking-wider text-gold-300">
                    Filter Warna
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => set({ grayscale: false })}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                        !state.grayscale
                          ? "border-gold-300 bg-gold-300 text-night-900"
                          : "border-white/15 text-paper/70 hover:border-gold-300/40"
                      }`}
                    >
                      <Palette size={14} /> Warna
                    </button>
                    <button
                      type="button"
                      onClick={() => set({ grayscale: true })}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition ${
                        state.grayscale
                          ? "border-gold-300 bg-gold-300 text-night-900"
                          : "border-white/15 text-paper/70 hover:border-gold-300/40"
                      }`}
                    >
                      <CircleDashed size={14} /> Grayscale
                    </button>
                  </div>
                </div>

                {/* Atur posisi foto */}
                <div className="mb-5">
                  <label className="mb-2 block font-display text-xs font-bold uppercase tracking-wider text-gold-300">
                    Atur Posisi Foto
                  </label>
                  <Button variant="secondary" size="sm" className="w-full" onClick={() => setAdjustIndex(0)}>
                    <Move size={14} /> Geser & Zoom Foto
                  </Button>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-paper/40">
                    Atau tap langsung foto di preview. Seret (di HP: tahan dulu) satu foto ke slot lain buat tukar posisi.
                  </p>
                </div>

                {/* Retake per-foto */}
                <div className="mb-5">
                  <label className="mb-2.5 block font-display text-xs font-bold uppercase tracking-wider text-gold-300">
                    Ambil Ulang Foto · sisa {Math.max(0, MAX_RETAKES - state.retakesUsed)}x
                  </label>
                  <div className="flex flex-col gap-2">
                    {state.photos.map((src, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2.5 rounded-xl border border-gold-300/20 bg-night-900/50 p-2"
                      >
                        <img
                          src={src}
                          alt={`Foto ${i + 1}`}
                          className="h-10 w-[52px] flex-shrink-0 rounded-md border border-gold-300/25 object-cover"
                        />
                        <span className="flex-1 font-display text-xs font-bold text-paper">Foto {i + 1}</span>
                        <button
                          type="button"
                          onClick={() => retakePhoto(i)}
                          disabled={state.retakesUsed >= MAX_RETAKES}
                          className="flex items-center gap-1 rounded-full border border-gold-300/40 px-3 py-1.5 text-[11px] text-gold-300 transition hover:bg-gold-300/10 disabled:opacity-40"
                        >
                          <RotateCcw size={12} /> Ulang
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <Button variant="ghost" size="sm" className="w-full" onClick={() => set({ step: "frame" })}>
                  <ChevronLeft size={14} /> Ganti Frame
                </Button>
              </Card>

              <Button
                variant="primary"
                size="lg"
                className="w-full"
                onClick={() => set({ step: "done" })}
                disabled={!state.strip}
              >
                <Check size={16} /> Simpan & Download →
              </Button>

              {!state.strip && (
                <p className="mt-2 text-center text-[11px] text-paper/40">
                  Strip sedang dirender...
                </p>
              )}
            </div>
          </div>
        </div>
      );
    }

    // ─── STEP: done ───────────────────────────────────────────────
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-10 md:px-8">
        <div className="mb-7 text-center">
          <Mascot pose={1} size={140} className="mx-auto mb-2 block" />
          <h1 className="font-display text-3xl font-bold text-paper md:text-4xl">Foto Siap!</h1>
          <p className="mt-1.5 text-[15px] text-paper/50">
            Download stripnya atau bagikan langsung ke Story / chat.
          </p>
          {caption && (
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(caption).then(
                  () => {
                    setCaptionCopied(true);
                    playSound("confirm");
                    setTimeout(() => setCaptionCopied(false), 2000);
                  },
                  () => undefined,
                );
              }}
              title="Klik untuk salin caption"
              className="mx-auto mt-3 flex max-w-md items-center justify-center gap-2 rounded-full border border-gold-300/25 bg-night-800/60 px-4 py-2 text-xs text-paper/70 transition hover:border-gold-300/50 hover:text-gold-300"
            >
              {captionCopied ? <Check size={13} /> : <Copy size={13} />}
              {captionCopied ? "Caption tersalin!" : caption}
            </button>
          )}
        </div>

        <div className="grid items-start gap-7 sm:grid-cols-[260px_minmax(0,1fr)]">
          <div className="flex flex-col justify-self-center gap-3 sm:justify-self-auto">
            {state.strip ? (
              <img
                src={state.strip}
                alt="Strip foto kamu"
                className="max-w-full rounded-xl border border-gold-300/25 shadow-[0_0_40px_rgba(134,65,145,0.4)]"
              />
            ) : (
              <div className="flex h-64 w-52 items-center justify-center rounded-xl border border-gold-300/20 bg-night-800/50 text-xs text-paper/40">
                Merender strip…
              </div>
            )}
            <Button variant="primary" onClick={downloadStrip} disabled={!state.strip}>
              <Download size={16} /> Download Strip
            </Button>
            {canShareDataUrl(state.strip) && (
              <Button variant="secondary" onClick={() => void shareStrip()} disabled={!state.strip}>
                <Share2 size={16} /> Bagikan
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={resetBooth}>
              <RefreshCw size={14} /> Sesi Baru
            </Button>
          </div>

          <div>
            {state.sessionVideo && state.videoStatus !== "none" && (
              <LiveStripPanel
                video={state.sessionVideo}
                status={state.videoStatus === "ready" ? "ready" : state.videoStatus === "failed" ? "failed" : "rendering"}
                progress={videoProgress}
              />
            )}
            <Card className="mt-6">
              <div className="flex items-center gap-2.5">
                <Sparkles size={16} className="text-gold-400" />
                <h2 className="font-display text-base font-bold text-paper">Terima kasih sudah foto!</h2>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-paper/50">
                Foto hanya tersimpan di perangkat ini — tidak ada yang dikirim ke server. Download atau bagikan
                sebelum menutup halaman, ya.
              </p>
            </Card>
          </div>
        </div>
      </div>
    );
  })();

  return (
    <div className="min-h-full">
      {content}
      <BoothDialog dialog={dialog} onClose={closeDialog} />
    </div>
  );
}

/** Web Share with files needs the blob — check without building it twice. */
function canShareDataUrl(dataUrl) {
  if (!dataUrl) return false;
  try {
    const file = new File([new Blob([])], "probe.jpg", { type: "image/jpeg" });
    return typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}
