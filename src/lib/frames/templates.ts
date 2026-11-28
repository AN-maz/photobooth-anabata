import type { FrameSlot } from "@/lib/strip/canvas";

export interface FrameTemplate {
  id: string;
  name: string;
  photoCount: 2 | 3 | 4;
  frameWidth: number;
  frameHeight: number;
  slots: FrameSlot[];
  defaultBackground: string;
  padding: number;
}

const STRIP_W = 720;
const GRID_W = 1080;

export const FRAME_TEMPLATES: FrameTemplate[] = [
  {
    id: "strip-2",
    name: "Strip 2 Foto",
    photoCount: 2,
    frameWidth: STRIP_W,
    frameHeight: 1140,
    defaultBackground: "#FFFFFF",
    padding: 40,
    slots: [
      { x: 40, y: 40, w: 640, h: 480 },
      { x: 40, y: 560, w: 640, h: 480 },
    ],
  },
  {
    id: "strip-3",
    name: "Strip 3 Foto",
    photoCount: 3,
    frameWidth: STRIP_W,
    frameHeight: 1680,
    defaultBackground: "#FFFFFF",
    padding: 40,
    slots: [
      { x: 40, y: 40, w: 640, h: 480 },
      { x: 40, y: 560, w: 640, h: 480 },
      { x: 40, y: 1080, w: 640, h: 480 },
    ],
  },
  {
    id: "strip-4",
    name: "Strip 4 Foto",
    photoCount: 4,
    frameWidth: STRIP_W,
    frameHeight: 2220,
    defaultBackground: "#FFFFFF",
    padding: 40,
    slots: [
      { x: 40, y: 40, w: 640, h: 480 },
      { x: 40, y: 560, w: 640, h: 480 },
      { x: 40, y: 1080, w: 640, h: 480 },
      { x: 40, y: 1600, w: 640, h: 480 },
    ],
  },
  {
    id: "grid-4",
    name: "Grid 2x2",
    photoCount: 4,
    frameWidth: GRID_W,
    frameHeight: 1080,
    defaultBackground: "#FFFFFF",
    padding: 40,
    slots: [
      { x: 40, y: 40, w: 480, h: 480 },
      { x: 560, y: 40, w: 480, h: 480 },
      { x: 40, y: 560, w: 480, h: 480 },
      { x: 560, y: 560, w: 480, h: 480 },
    ],
  },
  {
    id: "polaroid-3",
    name: "Polaroid 3 Foto",
    photoCount: 3,
    frameWidth: 780,
    frameHeight: 1980,
    defaultBackground: "#FFFFFF",
    padding: 60,
    slots: [
      { x: 60, y: 60, w: 660, h: 500 },
      { x: 60, y: 660, w: 660, h: 500 },
      { x: 60, y: 1260, w: 660, h: 500 },
    ],
  },
];

export function getTemplate(id: string): FrameTemplate | undefined {
  return FRAME_TEMPLATES.find((t) => t.id === id);
}
