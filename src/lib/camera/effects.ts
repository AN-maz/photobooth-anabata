/**
 * Camera effect catalog. Every effect is a GLSL fragment body that maps the
 * sampled video color/uv to an output color, so preview, captured photo and
 * recorded video all go through the exact same GPU pass (WYSIWYG, no CPU
 * per-pixel loops).
 *
 * To add an effect: append an entry here. Available in the shader body:
 *   vec2 uv            — texture coordinate (already mirrored)
 *   vec2 u_res         — output size in pixels
 *   float u_time       — seconds since start
 *   vec3 tex(vec2 uv)  — sample the camera frame
 *   helpers: luma, saturate, contrast, sepia, hueRotate
 * The body must assign `vec3 color`.
 */

export interface CameraEffect {
  id: string;
  name: string;
  icon: string;
  shader: string;
}

export const CAMERA_EFFECTS: CameraEffect[] = [
  { id: "normal", name: "Normal", icon: "✨", shader: `color = tex(uv);` },
  {
    id: "bw",
    name: "B&W",
    icon: "🎬",
    shader: `color = contrast(saturate(tex(uv), 0.0), 1.3);`,
  },
  {
    id: "noir",
    name: "Film Noir",
    icon: "🕶️",
    shader: `color = contrast(saturate(tex(uv), 0.0), 1.9) * 0.85;`,
  },
  {
    id: "vintage",
    name: "Vintage",
    icon: "📜",
    shader: `color = saturate(contrast(sepia(tex(uv), 0.7), 1.1), 1.2) * 0.95;`,
  },
  {
    id: "warm",
    name: "Warm Sunset",
    icon: "🌅",
    shader: `color = contrast(hueRotate(saturate(sepia(tex(uv), 0.35), 1.7), -15.0), 1.05);`,
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk",
    icon: "🌆",
    shader: `color = contrast(saturate(hueRotate(tex(uv), 190.0), 2.2), 1.25);`,
  },
  { id: "invert", name: "Negative", icon: "🔄", shader: `color = 1.0 - tex(uv);` },
  {
    id: "softglow",
    name: "Soft Glow",
    icon: "🌸",
    shader: `
      vec2 px = 3.0 / u_res;
      vec3 blur = tex(uv) * 0.2
        + (tex(uv + vec2(px.x, 0.0)) + tex(uv - vec2(px.x, 0.0))
         + tex(uv + vec2(0.0, px.y)) + tex(uv - vec2(0.0, px.y))) * 0.12
        + (tex(uv + px) + tex(uv - px)
         + tex(uv + vec2(px.x, -px.y)) + tex(uv + vec2(-px.x, px.y))) * 0.08;
      vec3 base = tex(uv);
      color = contrast(1.0 - (1.0 - base) * (1.0 - blur * 0.45), 1.05) * 1.02;`,
  },
  {
    id: "pixel",
    name: "8-Bit Pixel",
    icon: "👾",
    shader: `
      float cell = max(8.0, floor(u_res.x / 48.0));
      vec2 grid = (floor(uv * u_res / cell) + 0.5) * cell / u_res;
      color = floor(tex(grid) * 6.0 + 0.5) / 6.0;`,
  },
  {
    id: "thermal",
    name: "Thermal",
    icon: "🔥",
    shader: `
      float l = luma(tex(uv));
      vec3 c0 = vec3(0.0, 0.0, 0.5);
      vec3 c1 = vec3(0.5, 0.0, 1.0);
      vec3 c2 = vec3(1.0, 0.0, 0.0);
      vec3 c3 = vec3(1.0, 1.0, 0.0);
      vec3 c4 = vec3(1.0, 1.0, 1.0);
      color = l < 0.25 ? mix(c0, c1, l * 4.0)
            : l < 0.5  ? mix(c1, c2, (l - 0.25) * 4.0)
            : l < 0.75 ? mix(c2, c3, (l - 0.5) * 4.0)
            :            mix(c3, c4, (l - 0.75) * 4.0);`,
  },
  {
    id: "xray",
    name: "X-Ray",
    icon: "🩻",
    shader: `
      float l = 1.0 - luma(tex(uv));
      color = clamp(vec3(l * 0.16, l * 1.25, l * 1.65), 0.0, 1.0);`,
  },
  {
    id: "fisheye",
    name: "Fisheye",
    icon: "👁️",
    shader: `
      vec2 aspect = vec2(u_res.x / u_res.y, 1.0);
      vec2 d = (uv - 0.5) * aspect;
      float r = length(d);
      float R = 0.5;
      vec2 src = r < R ? 0.5 + (d * pow(r / R, 0.8)) / aspect : uv;
      color = tex(src);`,
  },
  {
    id: "wave",
    name: "Wave",
    icon: "🌊",
    shader: `
      float t = u_time * 3.3;
      vec2 p = uv * u_res / (u_res.x / 640.0);
      vec2 offset = vec2(sin(p.y / 10.0 + t) * 12.0, cos(p.x / 10.0 + t) * 7.0);
      color = tex(uv + offset * (u_res.x / 640.0) / u_res);`,
  },
  {
    id: "glitch",
    name: "Glitch",
    icon: "⚡",
    shader: `
      float line = floor(uv.y * u_res.y / 4.0);
      float band = step(0.82, fract(sin(line * 12.9898 + floor(u_time * 12.0)) * 43758.5453));
      float jitter = band * sin(u_time * 40.0 + line) * 0.02;
      float shift = 0.012;
      color = vec3(
        tex(uv + vec2(-shift + jitter, 0.0)).r,
        tex(uv + vec2(jitter * 0.5, 0.0)).g,
        tex(uv + vec2(shift - jitter, 0.0)).b);`,
  },
];

export const DEFAULT_EFFECT_ID = "normal";

export function getEffect(id: string): CameraEffect {
  return CAMERA_EFFECTS.find((e) => e.id === id) ?? CAMERA_EFFECTS[0];
}
