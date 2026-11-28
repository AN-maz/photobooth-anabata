/**
 * Renders a camera frame (mirrored, with an effect) onto a canvas.
 *
 * WebGL path: one cached shader program per effect, video uploaded as a
 * texture each frame — all pixel work happens on the GPU, so live preview
 * stays at display refresh rate even with distortion effects.
 * Canvas2D path: fallback when WebGL is unavailable (effects disabled).
 *
 * The same renderer output is used for preview, still capture and video
 * recording, so what the user sees is exactly what they get.
 */

import { CAMERA_EFFECTS, getEffect } from "./effects";

export interface FrameRenderer {
  /** Owned by the renderer — mount it in the DOM to show the preview. */
  readonly canvas: HTMLCanvasElement;
  /** False once the GPU context is lost; create a new renderer then. */
  readonly alive: boolean;
  readonly supportsEffects: boolean;
  /** Draws one frame. Resizes the canvas to the source size (capped). */
  render(source: HTMLVideoElement, effectId: string, timeSec: number): void;
  dispose(): void;
}

/** Longest edge of the render target — keeps 4K webcams from melting phones. */
const MAX_EDGE = 1920;

function targetSize(video: HTMLVideoElement): [number, number] {
  const w = video.videoWidth || 1280;
  const h = video.videoHeight || 720;
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  return [Math.round(w * scale), Math.round(h * scale)];
}

const VERTEX_SHADER = `
attribute vec2 a_pos;
varying vec2 v_uv;
uniform float u_mirror;
void main() {
  vec2 uv = a_pos * 0.5 + 0.5;
  v_uv = vec2(mix(uv.x, 1.0 - uv.x, u_mirror), uv.y);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

// highp where available: mediump on phones breaks the noise/coordinate math
// in glitch/wave (visible banding and stuck patterns).
const FRAGMENT_PRELUDE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_time;

vec3 tex(vec2 p) { return texture2D(u_tex, clamp(p, 0.0, 1.0)).rgb; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 saturate(vec3 c, float s) { return mix(vec3(luma(c)), c, s); }
vec3 contrast(vec3 c, float k) { return (c - 0.5) * k + 0.5; }
vec3 sepia(vec3 c, float a) {
  vec3 s = vec3(dot(c, vec3(0.393, 0.769, 0.189)),
                dot(c, vec3(0.349, 0.686, 0.168)),
                dot(c, vec3(0.272, 0.534, 0.131)));
  return mix(c, s, a);
}
// Same matrix as CSS hue-rotate()
vec3 hueRotate(vec3 c, float deg) {
  float a = cos(radians(deg));
  float b = sin(radians(deg));
  return vec3(
    dot(c, vec3(0.213 + 0.787 * a - 0.213 * b, 0.715 - 0.715 * a - 0.715 * b, 0.072 - 0.072 * a + 0.928 * b)),
    dot(c, vec3(0.213 - 0.213 * a + 0.143 * b, 0.715 + 0.285 * a + 0.140 * b, 0.072 - 0.072 * a - 0.283 * b)),
    dot(c, vec3(0.213 - 0.213 * a - 0.787 * b, 0.715 - 0.715 * a + 0.715 * b, 0.072 + 0.928 * a + 0.072 * b)));
}
`;

interface ProgramInfo {
  program: WebGLProgram;
  uRes: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uMirror: WebGLUniformLocation | null;
}

class WebGLRenderer implements FrameRenderer {
  readonly supportsEffects = true;
  alive = true;
  private disposed = false;
  private programs = new Map<string, ProgramInfo>();
  /** Effects whose shader failed on this GPU — never retried, so a bad driver can't stall every frame. */
  private broken = new Set<string>();
  private texture: WebGLTexture;
  private buffer: WebGLBuffer;

  constructor(readonly canvas: HTMLCanvasElement, private gl: WebGLRenderingContext) {
    const buffer = gl.createBuffer();
    const texture = gl.createTexture();
    if (!buffer || !texture) throw new Error("WebGL init failed");
    this.buffer = buffer;
    this.texture = texture;
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.alive = false;
    });

    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    // Compile the default program eagerly so a broken driver fails here
    // (and we fall back to Canvas2D) instead of mid-session.
    this.getProgram("normal");
    this.prewarm();
  }

  /**
   * Compiles the remaining effects one per idle slot. Compiling on first use
   * stalled the preview for 80–230 ms each time a new effect was picked.
   */
  private prewarm(): void {
    const pending = CAMERA_EFFECTS.map((e) => e.id);
    const schedule: (cb: () => void) => void =
      typeof requestIdleCallback === "function"
        ? (cb) => requestIdleCallback(cb, { timeout: 500 })
        : (cb) => setTimeout(cb, 50);
    const next = () => {
      if (this.disposed || !this.alive) return;
      const id = pending.shift();
      if (!id) return;
      this.programFor(id);
      schedule(next);
    };
    schedule(next);
  }

  /** Program for the effect, or the normal one if it can't compile here. */
  private programFor(effectId: string): ProgramInfo {
    if (!this.broken.has(effectId)) {
      try {
        return this.getProgram(effectId);
      } catch (err) {
        this.broken.add(effectId);
        console.error(`[camera] effect "${effectId}" unsupported on this GPU:`, err);
      }
    }
    return this.getProgram("normal");
  }

  private compile(type: number, src: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error("createShader failed");
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compile failed: ${log}`);
    }
    return shader;
  }

  private getProgram(effectId: string): ProgramInfo {
    const cached = this.programs.get(effectId);
    if (cached) return cached;

    const gl = this.gl;
    const effect = getEffect(effectId);
    const vs = this.compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = this.compile(
      gl.FRAGMENT_SHADER,
      `${FRAGMENT_PRELUDE}\nvoid main() {\n  vec2 uv = v_uv;\n  vec3 color;\n  ${effect.shader}\n  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);\n}`,
    );
    const program = gl.createProgram();
    if (!program) throw new Error("createProgram failed");
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Program link failed: ${gl.getProgramInfoLog(program)}`);
    }

    const info: ProgramInfo = {
      program,
      uRes: gl.getUniformLocation(program, "u_res"),
      uTime: gl.getUniformLocation(program, "u_time"),
      uMirror: gl.getUniformLocation(program, "u_mirror"),
    };
    this.programs.set(effectId, info);
    return info;
  }

  render(video: HTMLVideoElement, effectId: string, timeSec: number): void {
    if (!this.alive || video.readyState < 2) return;
    const gl = this.gl;
    const [w, h] = targetSize(video);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const info = this.programFor(effectId);

    gl.viewport(0, 0, w, h);
    gl.useProgram(info.program);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);

    const aPos = gl.getAttribLocation(info.program, "a_pos");
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.uniform2f(info.uRes, w, h);
    gl.uniform1f(info.uTime, timeSec);
    gl.uniform1f(info.uMirror, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose(): void {
    this.disposed = true;
    const gl = this.gl;
    this.programs.forEach((p) => gl.deleteProgram(p.program));
    this.programs.clear();
    gl.deleteTexture(this.texture);
    gl.deleteBuffer(this.buffer);
  }
}

class Canvas2DRenderer implements FrameRenderer {
  readonly supportsEffects = false;
  readonly alive = true;
  private ctx: CanvasRenderingContext2D;

  constructor(readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D not available");
    this.ctx = ctx;
  }

  render(video: HTMLVideoElement): void {
    if (video.readyState < 2) return;
    const [w, h] = targetSize(video);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.setTransform(-1, 0, 0, 1, w, 0);
    this.ctx.drawImage(video, 0, 0, w, h);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  dispose(): void {}
}

export function createFrameRenderer(): FrameRenderer {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      // Needed so toDataURL/captureStream always see the last frame, even
      // when read outside the frame it was drawn in.
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    if (gl) return new WebGLRenderer(canvas, gl);
  } catch (err) {
    console.warn("[camera] WebGL unavailable, falling back to Canvas2D:", err);
  }
  // A canvas that already has a WebGL context can't hand out a 2D one — use a fresh canvas.
  return new Canvas2DRenderer(document.createElement("canvas"));
}
