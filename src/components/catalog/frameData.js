/**
 * Adapter: converts FRAME_TEMPLATES (src/lib/frames/templates.ts — layout
 * geometry for the booth canvas) into the display "Frame" shape the catalog
 * components expect (like the old repo's DB-backed Frame type). Categories and
 * preview images are derived, since templates.ts only knows geometry.
 */
import { FRAME_TEMPLATES } from "../../lib/frames/templates.ts";

const CATEGORY_BY_ID = {
  "strip-2": "photostrip",
  "strip-3": "photostrip",
  "strip-4": "photostrip",
  "grid-4": "grid",
  "polaroid-3": "estetik",
};

/** Frame images that actually exist in public/frames/. */
const IMAGE_BY_ID = {
  "the-1975": "/frames/the-1975.png",
};

export const CATEGORIES = [
  { key: "all", label: "Semua Format" },
  { key: "photostrip", label: "Photostrip" },
  { key: "grid", label: "Grid Layout" },
  { key: "estetik", label: "Estetik" },
];

export function frameToDisplay(tpl, index = 0) {
  const category = CATEGORY_BY_ID[tpl.id] ?? "estetik";
  return {
    id: tpl.id,
    name: tpl.name,
    category,
    photoCount: tpl.photoCount,
    frameWidth: tpl.frameWidth,
    frameHeight: tpl.frameHeight,
    // Preview image, if any asset is published for this template.
    imagePath: IMAGE_BY_ID[tpl.id] ?? null,
    description: "",
    price: 0, // booth-nya gratis
  };
}

export function getCatalogFrames() {
  return FRAME_TEMPLATES.map(frameToDisplay);
}

export function filterByCategory(frames, category) {
  if (!category || category === "all") return frames;
  return frames.filter((f) => f.category === category);
}
