import type { UpscaleAlgorithm } from '../../types/localImaging';
import { applyNaturalSharpeningAndDetail } from './ImageSharpening';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-8) return 1;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

function kernelWeight(x: number, algo: UpscaleAlgorithm): number {
  const ax = Math.abs(x);
  if (algo === 'bilinear') {
    return ax < 1 ? 1 - ax : 0;
  }
  if (algo === 'bicubic') {
    // Catmull-Rom cubic kernel (a = -0.5)
    if (ax <= 1) return 1.5 * ax * ax * ax - 2.5 * ax * ax + 1;
    if (ax < 2) return -0.5 * ax * ax * ax + 2.5 * ax * ax - 4 * ax + 2;
    return 0;
  }
  // Lanczos-3
  if (ax < 3) return sinc(x) * sinc(x / 3);
  return 0;
}

function getKernelRadius(algo: UpscaleAlgorithm): number {
  if (algo === 'lanczos3') return 3;
  if (algo === 'bicubic') return 2;
  return 1;
}

export function getUpscaleMethodLabel(algo: UpscaleAlgorithm): string {
  if (algo === 'lanczos3') return 'Lanczos-3 (redimensionamento tradicional de alta nitidez)';
  if (algo === 'bicubic') return 'Bicúbico Catmull-Rom (redimensionamento suave)';
  return 'Bilinear (redimensionamento rápido)';
}

/**
 * Separable 2-pass high-quality resampler running 100% locally.
 * Note: This is traditional interpolation (NOT generative AI super-resolution).
 */
export function resampleImagePixels(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  algorithm: UpscaleAlgorithm = 'lanczos3',
  options: { postSharpen?: number; signal?: AbortSignal } = {}
): Uint8ClampedArray {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);

  const radius = getKernelRadius(algorithm);
  const scaleX = safeSrcW / safeDstW;
  const scaleY = safeSrcH / safeDstH;
  const supportX = radius * Math.max(1, scaleX);
  const supportY = radius * Math.max(1, scaleY);

  // Horizontal pass -> Float32 buffer to preserve precision without intermediate clipping
  const temp = new Float32Array(safeDstW * safeSrcH * 4);
  const invScaleX = Math.max(1, scaleX);

  for (let x = 0; x < safeDstW; x++) {
    if (options.signal?.aborted && (x & 63) === 0) {
      throw new DOMException('Redimensionamento cancelado.', 'AbortError');
    }
    const center = (x + 0.5) * scaleX - 0.5;
    const start = Math.max(0, Math.floor(center - supportX));
    const end = Math.min(safeSrcW - 1, Math.ceil(center + supportX));
    const weights: number[] = [];
    let wSum = 0;
    for (let sx = start; sx <= end; sx++) {
      const w = kernelWeight((sx - center) / invScaleX, algorithm);
      weights.push(w);
      wSum += w;
    }
    const norm = wSum !== 0 ? 1 / wSum : 1;

    for (let y = 0; y < safeSrcH; y++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const srcRow = y * safeSrcW * 4;
      for (let k = 0; k < weights.length; k++) {
        const w = weights[k] * norm;
        if (w === 0) continue;
        const si = srcRow + (start + k) * 4;
        r += src[si] * w;
        g += src[si + 1] * w;
        b += src[si + 2] * w;
        a += src[si + 3] * w;
      }
      const di = (y * safeDstW + x) * 4;
      temp[di] = r;
      temp[di + 1] = g;
      temp[di + 2] = b;
      temp[di + 3] = a;
    }
  }

  // Vertical pass -> final RGBA Uint8ClampedArray
  const out = new Uint8ClampedArray(safeDstW * safeDstH * 4);
  const invScaleY = Math.max(1, scaleY);

  for (let y = 0; y < safeDstH; y++) {
    if (options.signal?.aborted && (y & 63) === 0) {
      throw new DOMException('Redimensionamento cancelado.', 'AbortError');
    }
    const center = (y + 0.5) * scaleY - 0.5;
    const start = Math.max(0, Math.floor(center - supportY));
    const end = Math.min(safeSrcH - 1, Math.ceil(center + supportY));
    const weights: number[] = [];
    let wSum = 0;
    for (let sy = start; sy <= end; sy++) {
      const w = kernelWeight((sy - center) / invScaleY, algorithm);
      weights.push(w);
      wSum += w;
    }
    const norm = wSum !== 0 ? 1 / wSum : 1;

    for (let x = 0; x < safeDstW; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = 0; k < weights.length; k++) {
        const w = weights[k] * norm;
        if (w === 0) continue;
        const ti = ((start + k) * safeDstW + x) * 4;
        r += temp[ti] * w;
        g += temp[ti + 1] * w;
        b += temp[ti + 2] * w;
        a += temp[ti + 3] * w;
      }
      const oi = (y * safeDstW + x) * 4;
      out[oi] = clampByte(r);
      out[oi + 1] = clampByte(g);
      out[oi + 2] = clampByte(b);
      out[oi + 3] = clampByte(a);
    }
  }

  const postSharpen = options.postSharpen ?? 0;
  if (postSharpen > 0) {
    applyNaturalSharpeningAndDetail(out, safeDstW, safeDstH, postSharpen, 0, {
      signal: options.signal,
    });
  }

  return out;
}
