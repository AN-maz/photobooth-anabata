import { useMemo, useState } from "react";
import { SearchX } from "lucide-react";
import FrameCard from "./FrameCard.jsx";
import CategoryFilter from "./CategoryFilter.jsx";
import { filterByCategory } from "./frameData.js";

export default function FrameGrid({ frames }) {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return filterByCategory(frames, category).filter((f) => {
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        (f.category ?? "").toLowerCase().includes(q) ||
        (f.description ?? "").toLowerCase().includes(q)
      );
    });
  }, [frames, category, query]);

  return (
    <div>
      <div className="card-surface mb-8 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        <CategoryFilter selected={category} onSelect={setCategory} />
        <div className="relative sm:w-64">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari frame…"
            className="w-full rounded-full border border-gold-300/25 bg-night-900/60 px-4 py-2 text-sm text-paper placeholder:text-paper/40 focus:border-gold-400/60 focus:outline-none"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card-surface flex flex-col items-center gap-3 py-16 text-center">
          <SearchX size={36} className="text-gold-400/70" />
          <p className="text-paper/70">Nggak ada frame yang cocok, coba kata kunci lain yuk ✦</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
          {filtered.map((frame) => (
            <FrameCard key={frame.id} frame={frame} />
          ))}
        </div>
      )}
    </div>
  );
}
