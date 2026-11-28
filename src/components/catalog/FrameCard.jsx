import { useNavigate } from "react-router-dom";
import { Images, ArrowRight } from "lucide-react";

const CATEGORY_LABELS = {
  photostrip: "Photostrip",
  grid: "Grid",
  estetik: "Estetik",
};

export default function FrameCard({ frame }) {
  const navigate = useNavigate();
  const catLabel = CATEGORY_LABELS[frame.category] ?? frame.category?.toUpperCase() ?? "TEMPLATE";

  return (
    <button
      id={`frame-card-${frame.id}`}
      onClick={() => navigate(`/booth?frame=${frame.id}`)}
      className="card-surface group overflow-hidden text-left transition duration-300 hover:-translate-y-1 hover:border-gold-400/50 hover:glow-gold"
    >
      {/* Preview */}
      <div className="relative flex items-center justify-center bg-gradient-to-b from-night-800/80 to-night-900/90 p-4"
           style={{ aspectRatio: "3 / 4" }}>
        {frame.imagePath ? (
          <img
            src={frame.imagePath}
            alt={frame.name}
            loading="lazy"
            className="max-h-full max-w-full rounded-md object-contain drop-shadow-[0_4px_16px_rgba(0,0,0,0.45)] transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          /* Placeholder: mini mockup of the frame layout */
          <div
            className="flex w-1/2 flex-col gap-[6%] rounded-sm border border-gold-300/30 bg-paper/90 p-[6%]"
            style={{ aspectRatio: `${frame.frameWidth ?? 720} / ${frame.frameHeight ?? 1140}` }}
          >
            {Array.from({ length: frame.photoCount ?? 4 }).map((_, i) => (
              <div key={i} className="flex-1 rounded-[3px] bg-gradient-to-br from-nebula-400/50 to-night-700/60" />
            ))}
          </div>
        )}

        {/* Category pill */}
        <span className="absolute left-3 top-3 rounded-full border border-gold-300/40 bg-night-900/80 px-2.5 py-0.5 font-display text-[10px] font-bold uppercase tracking-widest text-gold-300 backdrop-blur">
          {catLabel}
        </span>

        {/* Photo count */}
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-display text-[10px] font-bold text-paper backdrop-blur">
          <Images size={11} /> {frame.photoCount} Foto
        </span>
      </div>

      {/* Info bar */}
      <div className="flex items-center justify-between gap-2 border-t border-gold-300/15 px-4 py-3">
        <h4 className="truncate font-display text-sm font-semibold text-paper">{frame.name}</h4>
        <span className="inline-flex shrink-0 items-center gap-1 font-display text-[10px] font-bold uppercase tracking-wider text-gold-400 transition group-hover:text-gold-300">
          Pilih <ArrowRight size={12} />
        </span>
      </div>
    </button>
  );
}
