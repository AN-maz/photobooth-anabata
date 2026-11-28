import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Mascot } from "../ui/Mascot.jsx";

// Modal used by the booth's back-navigation rules (and anything else that
// needs a choice). Ported from the LazyDazy booth, re-themed to the dark
// cosmic design system; Mascot pose is numeric (1|2) in this repo.

/**
 * @typedef {Object} BoothDialogAction
 * @property {string} label
 * @property {"primary" | "secondary" | "ember"} [variant]
 * @property {() => void} onClick
 */

/**
 * @typedef {Object} BoothDialogState
 * @property {string} title
 * @property {string} message
 * @property {1 | 2} [mascot]
 * @property {BoothDialogAction[]} actions
 */

/**
 * @param {{ dialog: BoothDialogState | null, onClose: () => void }} props
 */
export function BoothDialog({ dialog, onClose }) {
  const firstBtn = useRef(null);

  useEffect(() => {
    if (!dialog) return;
    firstBtn.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog, onClose]);

  if (!dialog) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night-900/80 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="booth-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="card-surface glow-gold w-full max-w-sm p-6 text-center"
      >
        {dialog.mascot && <Mascot pose={dialog.mascot} size={96} className="mx-auto mb-2 block" />}
        <h2 id="booth-dialog-title" className="mb-2 font-display text-xl font-bold text-paper">
          {dialog.title}
        </h2>
        <p className="mb-5 text-sm leading-relaxed text-paper/60">{dialog.message}</p>
        <div className="flex flex-col gap-2">
          {dialog.actions.map((a, i) => {
            const variant = a.variant ?? "secondary";
            const cls =
              variant === "primary"
                ? "bg-gradient-to-r from-gold-400 to-gold-500 text-night-900 font-bold hover:brightness-110"
                : variant === "ember"
                  ? "bg-ember-500 text-paper hover:bg-ember-600"
                  : "border border-gold-300/50 text-gold-300 hover:bg-gold-300/10";
            return (
              <button
                key={a.label}
                ref={i === 0 ? firstBtn : undefined}
                type="button"
                onClick={() => {
                  onClose();
                  a.onClick();
                }}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 transition ${cls}`}
              >
                {a.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
