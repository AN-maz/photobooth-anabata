import FrameGrid from "../components/catalog/FrameGrid.jsx";
import { getCatalogFrames } from "../components/catalog/frameData.js";

export default function Frames() {
  const frames = getCatalogFrames();

  return (
    <div className="mx-auto max-w-6xl px-5 py-14">
      <header className="mb-10 text-center">
        <span className="font-display text-xs font-bold uppercase tracking-[0.25em] text-gold-400">
          Katalog Frame
        </span>
        <h1 className="mt-2 font-display text-4xl font-bold">
          Pilih Frame{" "}
          <span className="font-accent text-transparent bg-clip-text bg-gradient-to-r from-gold-300 to-gold-500">Kamu</span>
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-paper/60">
          Semua frame gratis dipakai. Klik yang paling cocok sama momenmu, nanti langsung dibawa ke booth. ✦
        </p>
      </header>

      <FrameGrid frames={frames} />
    </div>
  );
}
