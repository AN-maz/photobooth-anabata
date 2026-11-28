import { useRef, useState } from "react";
import { Check, ImageUp, RotateCcw } from "lucide-react";
import { Button } from "../ui/Button.jsx";

// Ported from the LazyDazy booth: EXIF-aware decode + downscale, preview,
// then hand the data URL to the booth. Re-themed for the dark cosmic look.

/**
 * @param {{ onUpload: (dataUrl: string) => void, shotLabel?: string }} props
 */
export function PhotoUpload({ onUpload, shotLabel }) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  /** Phone photos are 12MP+; the strip is 1200px wide, so this is plenty. */
  async function normalizeImage(file) {
    const MAX_EDGE = 2000;
    const JPEG_QUALITY = 0.92;
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    } finally {
      bitmap.close();
    }
  }

  async function handleFile(file) {
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("File harus berupa gambar (JPG, PNG, WEBP).");
      return;
    }
    setLoading(true);
    try {
      setPreview(await normalizeImage(file));
    } catch {
      setError("Gambar ini nggak bisa dibuka. Coba format JPG atau PNG.");
    } finally {
      setLoading(false);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  }

  function handleChange(e) {
    const file = e.target.files?.[0];
    // Reset so picking the same file again still fires change.
    e.target.value = "";
    if (file) void handleFile(file);
  }

  function keep() {
    if (!preview) return;
    onUpload(preview);
    setPreview(null);
  }

  if (preview) {
    return (
      <div>
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-gold-300/25 bg-night-900">
          <img
            src={preview}
            alt="Preview foto yang diupload"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" }}
          />
          {shotLabel && (
            <span className="absolute bottom-2.5 left-2.5 rounded-full border border-gold-300/50 bg-night-900/85 px-3 py-1 font-display text-[11px] font-bold uppercase tracking-wider text-gold-300">
              {shotLabel}
            </span>
          )}
        </div>
        <p className="mt-2.5 text-center text-xs text-paper/50">
          Foto akan di-crop otomatis biar pas di slot frame.
        </p>
        <div className="mt-3 flex flex-wrap justify-center gap-3">
          <Button variant="secondary" onClick={() => { setPreview(null); inputRef.current?.click(); }}>
            <RotateCcw size={14} /> Ganti Foto
          </Button>
          <Button variant="primary" onClick={keep} autoFocus>
            <Check size={14} /> Pakai Foto →
          </Button>
        </div>
        <input ref={inputRef} type="file" accept="image/*" onChange={handleChange} className="hidden" />
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        disabled={loading}
        data-active={dragOver || undefined}
        className={`flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed transition ${
          dragOver
            ? "border-gold-300 bg-gold-300/10"
            : "border-gold-300/25 bg-night-800/40 hover:border-gold-300/50"
        } disabled:opacity-50`}
      >
        <span className={`flex h-16 w-16 items-center justify-center rounded-full border border-gold-300/40 bg-gold-300/10 text-gold-300 ${loading ? "animate-pulse" : ""}`}>
          <ImageUp size={30} />
        </span>
        <span className="font-display font-bold text-paper">
          {loading ? "Memproses foto…" : dragOver ? "Lepas di sini" : "Pilih / drop foto"}
        </span>
        <span className="text-xs text-paper/50">JPG, PNG atau WEBP — dari galeri HP atau laptop</span>
      </button>

      {error && (
        <p role="alert" className="mt-2.5 text-center text-sm font-semibold text-ember-500">
          {error}
        </p>
      )}

      <input ref={inputRef} type="file" accept="image/*" onChange={handleChange} className="hidden" />
    </div>
  );
}
