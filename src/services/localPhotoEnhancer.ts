import type { AIPhotoAdjustmentPlan } from '../types/aiPhoto';

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

/**
 * Loads a Blob into an ImageBitmap (or HTMLImageElement fallback) without losing resolution.
 */
async function loadImageSource(blob: Blob): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob);
    return {
      source: bmp,
      width: bmp.width,
      height: bmp.height,
      cleanup: () => bmp.close(),
    };
  }
  const url = URL.createObjectURL(blob);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Falha ao decodificar imagem para melhoria.'));
    el.src = url;
  });
  return {
    source: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    cleanup: () => URL.revokeObjectURL(url),
  };
}

/**
 * Applies an identity-preserving parametric enhancement plan at full original resolution.
 * Never alters facial structure, body proportions, or stretches dimensions artificially.
 */
export async function applyLocalPhotoEnhancement(
  sourceBlob: Blob,
  plan: Partial<AIPhotoAdjustmentPlan>,
  options: { outputMime?: 'image/jpeg' | 'image/png' | 'image/webp'; quality?: number } = {}
): Promise<{ blob: Blob; width: number; height: number; mimeType: string }> {
  const { source, width, height, cleanup } = await loadImageSource(sourceBlob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D indisponível para aplicar melhoria.');
    }

    ctx.drawImage(source, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    const exposureEV = (plan.exposure ?? 0) / 50; // ~ -0.7 .. +0.7 EV
    const exposureMult = Math.pow(2, exposureEV);
    const contrastFactor = 1 + (plan.contrast ?? 0) / 100;
    const highlightsAdj = (plan.highlights ?? 0) / 100;
    const shadowsAdj = (plan.shadows ?? 0) / 100;
    const tempAdj = (plan.temperature ?? 0) * 0.8;
    const tintAdj = (plan.tint ?? 0) * 0.65;
    const satFactor = 1 + (plan.saturation ?? 0) / 100;
    const clarityAmt = Math.max(0, Math.min(45, plan.clarity ?? 0)) / 100;
    const sharpenAmt = Math.max(0, Math.min(60, plan.sharpness ?? 0)) / 100;
    const denoiseAmt = Math.max(0, Math.min(60, plan.denoiseStrength ?? 0)) / 100;

    // 1. Optional gentle edge-preserving denoise (fast 3x3 luminance-weighted blend)
    if (denoiseAmt > 0.05 && width > 2 && height > 2 && width * height <= 12_000_000) {
      const copy = new Uint8ClampedArray(data);
      const strength = Math.min(0.48, denoiseAmt * 0.72);
      const rangeThreshold = 26 + denoiseAmt * 20;
      const stride = width * 4;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const i = y * stride + x * 4;
          const r0 = copy[i];
          const g0 = copy[i + 1];
          const b0 = copy[i + 2];
          const l0 = r0 * 0.299 + g0 * 0.587 + b0 * 0.114;

          let sr = r0;
          let sg = g0;
          let sb = b0;
          let sw = 1;

          const neighbors = [i - 4, i + 4, i - stride, i + stride];
          for (let n = 0; n < 4; n++) {
            const j = neighbors[n];
            const nr = copy[j];
            const ng = copy[j + 1];
            const nb = copy[j + 2];
            const nl = nr * 0.299 + ng * 0.587 + nb * 0.114;
            const diff = Math.abs(nl - l0);
            if (diff < rangeThreshold) {
              const w = 1 - diff / rangeThreshold;
              sr += nr * w;
              sg += ng * w;
              sb += nb * w;
              sw += w;
            }
          }

          data[i] = r0 + (sr / sw - r0) * strength;
          data[i + 1] = g0 + (sg / sw - g0) * strength;
          data[i + 2] = b0 + (sb / sw - b0) * strength;
        }
      }
    }

    // 2. Per-pixel exposure, highlight/shadow tone curve, white balance, contrast, and saturation
    for (let i = 0; i < data.length; i += 4) {
      let r = data[i] * exposureMult;
      let g = data[i + 1] * exposureMult;
      let b = data[i + 2] * exposureMult;

      // White balance
      r += tempAdj;
      b -= tempAdj;
      g += tintAdj * -0.5;
      r += tintAdj * 0.35;
      b += tintAdj * 0.35;

      // Luminance-aware shadows/highlights recovery
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const clampedLum = Math.max(0, Math.min(1, lum));
      const shadowWeight = Math.pow(1 - clampedLum, 2.0);
      const highlightWeight = Math.pow(clampedLum, 2.0);
      const toneLift = shadowsAdj * 52 * shadowWeight + highlightsAdj * 46 * highlightWeight;
      r += toneLift;
      g += toneLift;
      b += toneLift;

      // Contrast around mid-gray (128) + subtle midtone clarity boost
      const effContrast = contrastFactor + clarityAmt * 0.18 * (1 - Math.abs(clampedLum - 0.5) * 1.6);
      r = (r - 128) * effContrast + 128;
      g = (g - 128) * effContrast + 128;
      b = (b - 128) * effContrast + 128;

      // Saturation (protected from harsh neon clipping)
      const postLum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = postLum + (r - postLum) * satFactor;
      g = postLum + (g - postLum) * satFactor;
      b = postLum + (b - postLum) * satFactor;

      data[i] = clampByte(r);
      data[i + 1] = clampByte(g);
      data[i + 2] = clampByte(b);
    }

    // 3. Luminance-aware unsharp mask sharpening (avoids chromatic halos)
    if (sharpenAmt > 0.03 && width > 2 && height > 2 && width * height <= 12_000_000) {
      const base = new Uint8ClampedArray(data);
      const gain = sharpenAmt * 0.75;
      const stride = width * 4;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const i = y * stride + x * 4;
          const r0 = base[i];
          const g0 = base[i + 1];
          const b0 = base[i + 2];
          const l0 = r0 * 0.299 + g0 * 0.587 + b0 * 0.114;
          const lAvg =
            ((base[i - 4] + base[i + 4] + base[i - stride] + base[i + stride]) * 0.299 +
              (base[i - 3] + base[i + 5] + base[i - stride + 1] + base[i + stride + 1]) * 0.587 +
              (base[i - 2] + base[i + 6] + base[i - stride + 2] + base[i + stride + 2]) * 0.114) *
            0.25;
          const edge = l0 - lAvg;
          if (Math.abs(edge) > 1.5) {
            const delta = Math.max(-24, Math.min(24, edge * gain));
            data[i] = clampByte(r0 + delta);
            data[i + 1] = clampByte(g0 + delta);
            data[i + 2] = clampByte(b0 + delta);
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);

    const outMime =
      options.outputMime ||
      (sourceBlob.type === 'image/png' || sourceBlob.type === 'image/webp'
        ? sourceBlob.type
        : 'image/jpeg');
    const quality = options.quality ?? 0.94;

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Falha ao codificar imagem aprimorada.'))),
        outMime,
        quality
      );
    });

    return { blob, width, height, mimeType: outMime };
  } finally {
    cleanup();
  }
}

/**
 * Downscales only when exceeding server upload byte limits while keeping aspect ratio intact.
 */
export async function prepareImageForUpload(
  sourceBlob: Blob,
  maxBytes = 10 * 1024 * 1024,
  maxDim = 2560
): Promise<Blob> {
  if (
    sourceBlob.size <= maxBytes &&
    (sourceBlob.type === 'image/jpeg' || sourceBlob.type === 'image/png' || sourceBlob.type === 'image/webp')
  ) {
    return sourceBlob;
  }

  const { source, width, height, cleanup } = await loadImageSource(sourceBlob);
  try {
    const scale = Math.min(1, maxDim / Math.max(width, height));
    const tw = Math.max(1, Math.round(width * scale));
    const th = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) return sourceBlob;
    ctx.drawImage(source, 0, 0, tw, th);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Falha ao otimizar imagem para envio.'))),
        'image/jpeg',
        0.92
      );
    });
  } finally {
    cleanup();
  }
}

export function base64ToBlob(base64: string, mimeType = 'image/png'): Blob {
  const clean = base64.replace(/^data:image\/[a-z+]+;base64,/i, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function measureBlobDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  const { width, height, cleanup } = await loadImageSource(blob);
  cleanup();
  return { width, height };
}

export const DEFAULT_LOCAL_ENHANCE_PLAN: AIPhotoAdjustmentPlan = {
  exposure: 6,
  contrast: 10,
  highlights: -14,
  shadows: 18,
  temperature: 2,
  tint: 0,
  saturation: 5,
  clarity: 12,
  sharpness: 18,
  denoiseStrength: 10,
  whiteBalanceNote: 'Balanço local natural aplicado sem envio à nuvem.',
  qualityScore: 76,
  detectedIssues: [],
};
