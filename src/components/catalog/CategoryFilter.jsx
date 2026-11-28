import { CATEGORIES } from "./frameData.js";

export default function CategoryFilter({ selected, onSelect }) {
  return (
    <div className="flex flex-wrap gap-2.5" role="group" aria-label="Filter kategori frame">
      {CATEGORIES.map((cat) => {
        const active = selected === cat.key;
        return (
          <button
            key={cat.key}
            onClick={() => onSelect(cat.key)}
            className={`rounded-full border px-4 py-1.5 font-display text-sm tracking-wide transition ${
              active
                ? "border-gold-400 bg-gradient-to-r from-gold-400 to-gold-500 text-night-900 glow-gold"
                : "border-gold-300/25 bg-white/5 text-paper/70 hover:border-gold-300/50 hover:text-gold-300"
            }`}
            aria-pressed={active}
          >
            {cat.label}
          </button>
        );
      })}
    </div>
  );
}
