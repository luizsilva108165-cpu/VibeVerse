import type {
  ImagingEngineKind,
  LocalImageAdjustments,
  LocalMaskRegion,
} from '../../types/localImaging';
import { applyEdgePreservingNoiseReduction } from './ImageNoiseReduction';
import { applyColorAndToneCorrections } from './ImageColorCorrection';
import { applyNaturalSharpeningAndDetail } from './ImageSharpening';

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
in vec2 a_uv;
out vec2 v_uv;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_uv = a_uv;
}`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec2 u_texelSize;
uniform float u_exposure;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_temp;
uniform float u_tint;
uniform float u_sat;
uniform float u_localContrast;
uniform float u_sharpness;
uniform float u_detail;
uniform float u_vignette;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  vec4 src = texture(u_tex, v_uv);
  vec3 c = src.rgb;

  // Luminance-only sharpening / micro-detail before tonal clamp
  if (u_sharpness > 0.01 || u_detail > 0.01) {
    vec3 l = texture(u_tex, v_uv - vec2(u_texelSize.x, 0.0)).rgb;
    vec3 r = texture(u_tex, v_uv + vec2(u_texelSize.x, 0.0)).rgb;
    vec3 u = texture(u_tex, v_uv - vec2(0.0, u_texelSize.y)).rgb;
    vec3 d = texture(u_tex, v_uv + vec2(0.0, u_texelSize.y)).rgb;
    float edge = luma(c) - (luma(l) + luma(r) + luma(u) + luma(d)) * 0.25;
    float absE = abs(edge);
    if (absE > 0.008) {
      float delta = clamp(edge * (u_sharpness * 0.9 + u_detail * 0.45), -0.11, 0.11);
      c += vec3(delta);
    }
  }

  // Exposure + linear brightness
  c = c * pow(2.0, u_exposure) + vec3(u_brightness);

  // Temperature & tint
  c.r += u_temp + u_tint * 0.35;
  c.g -= u_tint * 0.55;
  c.b -= u_temp - u_tint * 0.35;

  // Shadow lift & highlight recovery
  float y = clamp(luma(c), 0.0, 1.0);
  float shadowW = (1.0 - y) * (1.0 - y);
  float highlightW = y * y;
  c += vec3(u_shadows * 0.22 * shadowW + u_highlights * 0.20 * highlightW);

  // Contrast + subtle midtone clarity
  float effContrast = u_contrast + u_localContrast * 0.22 * (1.0 - abs(y - 0.5) * 1.65);
  c = (c - vec3(0.5)) * effContrast + vec3(0.5);

  // Vibrance-style saturation with skin-tone protection
  float py = luma(c);
  if (abs(u_sat) > 0.001) {
    float effSat = 1.0 + u_sat;
    if (u_sat > 0.0) {
      float maxC = max(c.r, max(c.g, c.b));
      float minC = min(c.r, min(c.g, c.b));
      float pxSat = maxC > 0.004 ? (maxC - minC) / maxC : 0.0;
      bool isSkin = c.r > c.g && c.g > c.b && (c.r - c.b) > 0.07 && c.r > 0.23 && c.r < 0.96;
      float protect = isSkin ? 0.45 : (1.0 - pxSat * 0.55);
      effSat = 1.0 + u_sat * max(0.25, protect);
    }
    c = mix(vec3(py), c, effSat);
  }

  // Smooth corner vignette
  if (u_vignette > 0.01) {
    vec2 centered = v_uv * 2.0 - 1.0;
    float dist2 = dot(centered, centered);
    float vig = 1.0 - u_vignette * clamp((dist2 - 0.28) * 0.65, 0.0, 1.0);
    c *= vig;
  }

  outColor = vec4(clamp(c, 0.0, 1.0), src.a);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Attempts GPU-accelerated WebGL2 rendering for pure tonal/color/sharpness/vignette passes.
 * Falls back cleanly to Canvas 2D on any failure, context loss, or when unavailable.
 */
function tryWebGL2Render(
  sourceCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  adj: LocalImageAdjustments
): boolean {
  let gl: WebGL2RenderingContext | null = null;
  let program: WebGLProgram | null = null;
  let vs: WebGLShader | null = null;
  let fs: WebGLShader | null = null;
  let texture: WebGLTexture | null = null;
  let buffer: WebGLBuffer | null = null;

  try {
    const glCanvas = document.createElement('canvas');
    glCanvas.width = sourceCanvas.width;
    glCanvas.height = sourceCanvas.height;
    gl = glCanvas.getContext('webgl2', {
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return false;

    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    if (sourceCanvas.width > maxTex || sourceCanvas.height > maxTex) return false;

    vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return false;

    program = gl.createProgram();
    if (!program) return false;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;

    gl.useProgram(program);

    const quad = new Float32Array([
      -1, -1, 0, 1,
       1, -1, 1, 1,
      -1,  1, 0, 0,
       1,  1, 1, 0,
    ]);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(program, 'a_pos');
    const aUv = gl.getAttribLocation(program, 'a_uv');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);

    gl.uniform1i(gl.getUniformLocation(program, 'u_tex'), 0);
    gl.uniform2f(
      gl.getUniformLocation(program, 'u_texelSize'),
      1 / sourceCanvas.width,
      1 / sourceCanvas.height
    );
    gl.uniform1f(gl.getUniformLocation(program, 'u_exposure'), (adj.exposure || 0) / 48);
    gl.uniform1f(gl.getUniformLocation(program, 'u_brightness'), ((adj.brightness || 0) * 1.15) / 255);
    gl.uniform1f(gl.getUniformLocation(program, 'u_contrast'), 1 + (adj.contrast || 0) / 100);
    gl.uniform1f(gl.getUniformLocation(program, 'u_highlights'), (adj.highlights || 0) / 100);
    gl.uniform1f(gl.getUniformLocation(program, 'u_shadows'), (adj.shadows || 0) / 100);
    gl.uniform1f(gl.getUniformLocation(program, 'u_temp'), ((adj.temperature || 0) * 0.9) / 255);
    gl.uniform1f(gl.getUniformLocation(program, 'u_tint'), ((adj.tint || 0) * 0.7) / 255);
    gl.uniform1f(gl.getUniformLocation(program, 'u_sat'), (adj.saturation || 0) / 100);
    gl.uniform1f(gl.getUniformLocation(program, 'u_localContrast'), (adj.localContrast || 0) / 100);
    gl.uniform1f(gl.getUniformLocation(program, 'u_sharpness'), (adj.sharpness || 0) / 80);
    gl.uniform1f(gl.getUniformLocation(program, 'u_detail'), (adj.detailEnhancement || 0) / 60);
    gl.uniform1f(gl.getUniformLocation(program, 'u_vignette'), (adj.vignette || 0) / 100);

    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (gl.isContextLost()) return false;

    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return false;
    ctx.drawImage(glCanvas, 0, 0);
    return true;
  } catch {
    return false;
  } finally {
    if (gl) {
      if (texture) gl.deleteTexture(texture);
      if (buffer) gl.deleteBuffer(buffer);
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      if (program) gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }
}

/**
 * Pure pixel-buffer pipeline (works identically in Web Workers, Node.js tests, and Canvas 2D fallback).
 */
export function processImagePixelsCPU(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  adj: LocalImageAdjustments,
  options: {
    denoiseRadius?: 1 | 2;
    allowLocalContrast?: boolean;
    mask?: LocalMaskRegion | null;
    signal?: AbortSignal;
    onStage?: (stage: 'denoising' | 'correcting' | 'sharpening') => void;
  } = {}
): void {
  const originalCopy = options.mask ? new Uint8ClampedArray(data) : null;

  if ((adj.noiseReduction || 0) >= 3) {
    options.onStage?.('denoising');
    applyEdgePreservingNoiseReduction(data, width, height, adj.noiseReduction, {
      radius: options.denoiseRadius ?? 1,
      signal: options.signal,
    });
  }

  options.onStage?.('correcting');
  const effectiveAdj: LocalImageAdjustments =
    options.allowLocalContrast === false ? { ...adj, localContrast: 0 } : adj;
  applyColorAndToneCorrections(data, width, height, effectiveAdj, {
    signal: options.signal,
  });

  if ((adj.sharpness || 0) >= 2 || (adj.detailEnhancement || 0) >= 2) {
    options.onStage?.('sharpening');
    applyNaturalSharpeningAndDetail(
      data,
      width,
      height,
      adj.sharpness,
      adj.detailEnhancement,
      { signal: options.signal }
    );
  }

  // Non-destructive localized mask blending when user paints/selects a region
  if (originalCopy && options.mask && options.mask.width === width && options.mask.height === height) {
    const maskData = options.mask.data;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = maskData[i + 3] / 255;
      if (alpha >= 0.995) continue;
      if (alpha <= 0.005) {
        data[i] = originalCopy[i];
        data[i + 1] = originalCopy[i + 1];
        data[i + 2] = originalCopy[i + 2];
      } else {
        data[i] = originalCopy[i] + (data[i] - originalCopy[i]) * alpha;
        data[i + 1] = originalCopy[i + 1] + (data[i + 1] - originalCopy[i + 1]) * alpha;
        data[i + 2] = originalCopy[i + 2] + (data[i + 2] - originalCopy[i + 2]) * alpha;
      }
    }
  }
}

/**
 * Renders geometry transforms (crop, rotation, horizontal flip) onto a fresh canvas.
 */
export function drawWithGeometryTransforms(
  source: ImageBitmap | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  adj: LocalImageAdjustments,
  maxDimension?: number
): HTMLCanvasElement {
  const crop = adj.crop;
  const cx = crop ? Math.max(0, Math.min(0.95, crop.x)) * srcW : 0;
  const cy = crop ? Math.max(0, Math.min(0.95, crop.y)) * srcH : 0;
  const cw = crop ? Math.max(1, Math.min(srcW - cx, crop.w * srcW)) : srcW;
  const ch = crop ? Math.max(1, Math.min(srcH - cy, crop.h * srcH)) : srcH;

  const rot = adj.rotation || 0;
  const swap = rot === 90 || rot === 270;
  let outW = swap ? ch : cw;
  let outH = swap ? cw : ch;

  if (maxDimension && Math.max(outW, outH) > maxDimension) {
    const s = maxDimension / Math.max(outW, outH);
    outW = Math.max(1, Math.round(outW * s));
    outH = Math.max(1, Math.round(outH * s));
  } else {
    outW = Math.max(1, Math.round(outW));
    outH = Math.max(1, Math.round(outH));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Contexto Canvas 2D indisponível neste dispositivo.');
  }

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  if (rot) ctx.rotate((rot * Math.PI) / 180);
  if (adj.flipHorizontal) ctx.scale(-1, 1);
  const drawW = swap ? outH : outW;
  const drawH = swap ? outW : outH;
  ctx.drawImage(source, cx, cy, cw, ch, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
  return canvas;
}

/**
 * Executes the adjustment pipeline preferring WebGL2 when possible (no denoise / no WB / no mask)
 * and falling back seamlessly to Canvas 2D CPU pixel processing.
 */
export function runImageAdjustmentPipeline(options: {
  sourceCanvas: HTMLCanvasElement;
  adj: LocalImageAdjustments;
  preferWebGL2: boolean;
  denoiseRadius?: 1 | 2;
  allowLocalContrast?: boolean;
  mask?: LocalMaskRegion | null;
  signal?: AbortSignal;
  onStage?: (stage: 'denoising' | 'correcting' | 'sharpening') => void;
}): { outputCanvas: HTMLCanvasElement; engineUsed: ImagingEngineKind } {
  const { sourceCanvas, adj, preferWebGL2 } = options;
  const needsCpuPass =
    (adj.noiseReduction || 0) >= 3 ||
    (adj.whiteBalance || 0) > 1 ||
    (adj.colorCorrection || 0) > 1 ||
    Boolean(options.mask);

  if (preferWebGL2 && !needsCpuPass && typeof document !== 'undefined') {
    const outCanvas = document.createElement('canvas');
    outCanvas.width = sourceCanvas.width;
    outCanvas.height = sourceCanvas.height;
    options.onStage?.('correcting');
    if (tryWebGL2Render(sourceCanvas, outCanvas, adj)) {
      return { outputCanvas: outCanvas, engineUsed: 'webgl2' };
    }
  }

  // Canvas 2D fallback (also handles denoise, gray-world WB, and localized mask blending)
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Falha ao inicializar Canvas 2D para processamento.');
  }
  const imgData = ctx.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
  processImagePixelsCPU(imgData.data, sourceCanvas.width, sourceCanvas.height, adj, {
    denoiseRadius: options.denoiseRadius,
    allowLocalContrast: options.allowLocalContrast,
    mask: options.mask,
    signal: options.signal,
    onStage: options.onStage,
  });
  ctx.putImageData(imgData, 0, 0);
  return { outputCanvas: sourceCanvas, engineUsed: 'canvas2d' };
}
