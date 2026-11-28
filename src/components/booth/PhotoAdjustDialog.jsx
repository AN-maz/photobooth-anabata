import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCcw, Check } from "lucide-react";
import { clampAdjust, coverRect, DEFAULT_ADJUST, MAX_ZOOM } from "../../lib/strip/canvas";

// Large view of one slot with the frame around it: drag to move, pinch /
// wheel / slider to zoom. Logic ported 1:1 from the LazyDazy dialog; only the
// chrome was re-themed (glassy dark card, gold accents, rounded-full buttons).

/**
 * @param {{
 *   scene: import("./StripCanvas").SceneInfo,
 *   adjust: import("../../lib/strip/canvas").PhotoAdjust[],
 *   startIndex: number,
 *   onDone: (adjust: import("../../lib/strip/canvas").PhotoAdjust[]) => void,
 * }} props
 */
export function PhotoAdjustDialog({ scene, adjust, startIndex, onDone }) {
  const count = scene.slots.length;
  const [index, setIndex] = useState(Math.min(startIndex, count - 1));
  // Local copy: dragging re-renders only this dialog; the booth page is told on close.
  const [local, setLocal] = useState(adjust);
  const [box, setBox] = useState({ w: 280, h: 280 });
  const canvasRef = useRef(null);
  const localRef = useRef(local);
  const doneRef = useRef(onDone);
  // View = the slot plus some frame around it.
  const slot = scene.slots[index];
  const margin = slot.w * 0.15;
  const vx = Math.max(0, slot.x - margin);
  const vy = Math.max(0, slot.y - margin);
  const vw = Math.min(scene.w, slot.x + slot.w + margin) - vx;
  const vh = Math.min(scene.h, slot.y + slot.h + margin) - vy;
  const aspect = vw / vh;
  const cur = local[index] ?? DEFAULT_ADJUST;
  const curRef = useRef(cur);
  const closeRef = useRef(() => undefined);
  useEffect(() => {
    localRef.current = local;
    doneRef.current = onDone;
    curRef.current = cur;
    closeRef.current = () => doneRef.current(localRef.current);
  });

  function update(next) {
    setLocal((prev) => {
      const copy = [...prev];
      copy[index] = clampAdjust(next);
      return copy;
    });
  }
  const close = () => doneRef.current(localRef.current);

  // Crop box: as large as the screen allows, never wider than 460px.
  useEffect(() => {
    const fit = () => {
      const maxW = Math.min(window.innerWidth - 64, 460);
      const maxH = Math.max(160, window.innerHeight - 330);
      const w = Math.max(120, Math.min(maxW, maxH * aspect));
      setBox({ w: Math.round(w), h: Math.round(w / aspect) });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [aspect]);

  // Bitmap size is set here only (never as React props, which would wipe the drawing).
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    canvas.width = Math.round(box.w * dpr);
    canvas.height = Math.round(box.h * dpr);
    const k = canvas.width / vw;
    ctx.setTransform(k, 0, 0, k, -vx * k, -vy * k);
    scene.draw(ctx, scene.w, scene.h, local);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }, [scene, local, box, dpr, vx, vy, vw]);

  // Esc closes; page behind stops scrolling.
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, []);

  // Wheel needs a non-passive listener to stop the page from scrolling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e) => {
      e.preventDefault();
      const c = curRef.current;
      update({ ...c, zoom: c.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08) });
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [index]);

  // ─── Drag / pinch ───
  const pointers = useRef(new Map());
  const pinch = useRef(0);

  function onPointerDown(e) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }

  function onPointerMove(e) {
    const prev = pointers.current.get(e.pointerId);
    const img = scene.loaded[index];
    if (!prev || !img?.width || !img.height) return;
    const c = curRef.current;
    if (pointers.current.size >= 2) {
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)?.[1];
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!other || !pinch.current) return;
      const d = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      update({ ...c, zoom: c.zoom * (d / pinch.current) });
      pinch.current = d;
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Screen px -> strip units; the pan range is measured in strip units.
    const perPx = vw / box.w;
    const r = coverRect(img.width, img.height, 0, 0, slot.w, slot.h, c);
    update({
      zoom: c.zoom,
      x: r.rangeX > 0 ? c.x - ((e.clientX - prev.x) * perPx) / r.rangeX : c.x,
      y: r.rangeY > 0 ? c.y - ((e.clientY - prev.y) * perPx) / r.rangeY : c.y,
    });
  }

  function onPointerEnd(e) {
    pointers.current.delete(e.pointerId);
    pinch.current = 0;
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night-900/80 backdrop-blur-sm" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Atur posisi foto"
        onClick={(e) => e.stopPropagation()}
        className="card-surface glow-gold max-h-full w-fit max-w-full overflow-y-auto p-4"
      >
        <h2 className="mb-3 text-center font-display text-base font-bold text-paper">
          Atur Foto {index + 1} / {count}
        </h2>

        <div className="mb-2.5 flex justify-center">
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            style={{
              width: box.w,
              height: box.h,
              display: "block",
              touchAction: "none",
              cursor: "grab",
              borderRadius: "12px",
            }}
          />
        </div>

        <p className="mb-2 text-center text-[11px] text-paper/50">
          Seret untuk geser, cubit atau slider untuk zoom.
        </p>

        <input
          type="range"
          aria-label={`Zoom foto ${index + 1}`}
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={cur.zoom}
          onChange={(e) => update({ ...cur, zoom: Number(e.target.value) })}
          className="mb-2.5 w-full accent-gold-400"
        />

        {count > 1 && (
          <div className="mb-2.5 flex gap-1.5">
            {scene.slots.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIndex(i)}
                className={`flex-1 rounded-full border py-1.5 text-xs font-semibold transition ${
                  i === index
                    ? "border-gold-300/70 bg-gold-300/15 text-gold-300"
                    : "border-white/15 bg-white/5 text-paper/70 hover:border-gold-300/40"
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => update(DEFAULT_ADJUST)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-gold-300/50 bg-transparent px-3 py-2 text-xs text-gold-300 transition hover:bg-gold-300/10"
          >
            <RotateCcw size={13} /> Reset
          </button>
          <button
            type="button"
            onClick={close}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-gold-400 to-gold-500 px-3 py-2 text-xs font-bold text-night-900 transition hover:brightness-110"
          >
            <Check size={13} /> Selesai
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
