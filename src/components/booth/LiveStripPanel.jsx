import { useEffect, useMemo, useState } from "react";
import { Download, Share2, Video } from "lucide-react";
import { Button } from "../ui/Button.jsx";
import { Card } from "../ui/Card.jsx";
import { extensionFor } from "../../lib/camera/recorder";
import { saveBlob } from "../../lib/strip/download";
import { canShareBlob, shareBlob } from "../../lib/strip/share";
import { playSound } from "../../lib/booth/sounds";

// Done-step card for the session timelapse. Ported from the LazyDazy
// LiveStripPanel with the server upload removed — no backend here, so the
// video stays on the device: download it, or share it via the Web Share API.

/**
 * @param {{
 *   video: import("../../lib/camera/recorder").LiveClip | null,
 *   status: "rendering" | "ready" | "failed",
 *   progress: number,
 * }} props
 */
export function LiveStripPanel({ video, status, progress }) {
  return (
    <Card className="mt-6">
      <div className="mb-1.5 flex flex-wrap items-center gap-2.5">
        <span className="inline-flex rounded-full border border-gold-300/40 bg-gold-300/10 p-2 text-gold-300">
          <Video size={16} />
        </span>
        <h2 className="font-display text-xl font-bold text-paper">Timelapse Sesi</h2>
        {video && (
          <span className="rounded-full border border-gold-300/40 bg-gold-300/10 px-2.5 py-0.5 text-[11px] font-semibold text-gold-300">
            {Math.max(1, Math.round(video.durationMs / 1000))} detik
          </span>
        )}
      </div>
      <p className="mb-4 text-[13px] leading-relaxed text-paper/50">
        Sesi fotomu dari hitungan pertama sampai jepretan terakhir, dipercepat jadi video pendek — siap diposting ke
        Story.
      </p>

      {status === "rendering" && (
        <div className="py-4 text-center">
          <p className="mb-2.5 font-display text-xs font-bold uppercase tracking-widest text-gold-300/80">
            Menyusun timelapse… {Math.round(progress * 100)}%
          </p>
          <div className="mx-auto h-3 max-w-[320px] overflow-hidden rounded-full border border-gold-300/25 bg-night-900/70">
            <div
              className="h-full rounded-full bg-gradient-to-r from-nebula-400 to-gold-400 transition-[width] duration-150"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          <p className="mt-2.5 text-[11px] text-paper/40">
            Biarkan halaman ini tetap terbuka sebentar.
          </p>
        </div>
      )}

      {status === "failed" && (
        <p className="text-[13px] text-paper/50">
          Timelapse tidak bisa dibuat di browser ini. Strip fotomu tetap aman di atas.
        </p>
      )}

      {status === "ready" && video && <TimelapsePlayer video={video} />}
    </Card>
  );
}

function TimelapsePlayer({ video }) {
  const file = useMemo(
    () => new File([video.blob], `anabata-timelapse.${extensionFor(video.mimeType)}`, { type: video.blob.type }),
    [video],
  );
  const [url, setUrl] = useState(null);
  const [shareNote, setShareNote] = useState(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  function download() {
    saveBlob(file, file.name);
    playSound("downloaded");
  }

  const canShare = canShareBlob(file);

  async function share() {
    try {
      const result = await shareBlob(file, file.name, "Anabata Timelapse");
      if (result.outcome === "downloaded") {
        // Browser can't share files: fall back to a download.
        download();
        setShareNote("Browser ini nggak bisa bagikan file — videonya didownload saja.");
      }
    } catch (err) {
      console.error("[timelapse share]", err);
      setShareNote("Gagal membagikan video — coba download saja.");
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-5">
      {url && (
        <video
          src={url}
          controls
          autoPlay
          loop
          muted
          playsInline
          className="max-h-[420px] max-w-full rounded-2xl border border-gold-300/25 bg-night-900 shadow-[0_0_32px_rgba(134,65,145,0.4)]"
        />
      )}
      <div className="flex min-w-[200px] flex-1 flex-col gap-2.5">
        <Button variant="primary" onClick={download}>
          <Download size={16} /> Download Video
        </Button>
        {canShare && (
          <Button variant="secondary" onClick={share}>
            <Share2 size={16} /> Bagikan
          </Button>
        )}
        {shareNote ? (
          <p className="text-[11px] leading-relaxed text-paper/50">{shareNote}</p>
        ) : (
          <p className="text-[11px] leading-relaxed text-paper/40">
            Video hanya tersimpan di perangkat ini — download sebelum menutup halaman.
          </p>
        )}
      </div>
    </div>
  );
}
