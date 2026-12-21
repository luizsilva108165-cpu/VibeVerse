import type {
  ColorCastKind,
  ImageAnalysisReport,
  LocalImageAdjustments,
} from '../../types/localImaging';
import { NEUTRAL_LOCAL_ADJUSTMENTS } from '../../types/localImaging';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Computes deterministic, zero-network image quality metrics from RGBA pixel data.
 * Uses a fast strided sample for very large images to stay memory- and CPU-efficient.
 */
export function analyzeImagePixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: { faceRegionsDetected?: number } = {}
): ImageAnalysisReport {
  const totalPixels = Math.max(1, width * height);
  const targetSamples = 180_000;
  const stridePx = Math.max(1, Math.floor(totalPixels / targetSamples));
  const step = stridePx * 4;

  const hist = new Uint32Array(256);
  let sampleCount = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLum = 0;
  let sumSat = 0;
  let shadowClip = 0;
  let highlightClip = 0;

  for (let i = 0; i < rgba.length - 3; i += step) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const lum = Math.min(255, Math.max(0, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
    hist[lum]++;
    sampleCount++;
    sumR += r;
    sumG += g;
    sumB += b;
    sumLum += lum;
    if (lum <= 6) shadowClip++;
    if (lum >= 249) highlightClip++;

    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    if (maxC > 0) {
      sumSat += (maxC - minC) / maxC;
    }
  }

  const safeN = Math.max(1, sampleCount);
  const meanR = sumR / safeN;
  const meanG = sumG / safeN;
  const meanB = sumB / safeN;
  const meanLuminance = sumLum / safeN;
  const avgSaturation = sumSat / safeN;
  const shadowClipPct = (shadowClip / safeN) * 100;
  const highlightClipPct = (highlightClip / safeN) * 100;

  // Percentiles from histogram
  let cumulative = 0;
  let p5Luminance = 0;
  let medianLuminance = 128;
  let p95Luminance = 255;
  let gotP5 = false;
  let gotP50 = false;
  let gotP95 = false;

  const histogram: number[] = new Array(256);
  for (let bin = 0; bin < 256; bin++) {
    const count = hist[bin];
    histogram[bin] = count / safeN;
    cumulative += count;
    const frac = cumulative / safeN;
    if (!gotP5 && frac >= 0.05) {
      p5Luminance = bin;
      gotP5 = true;
    }
    if (!gotP50 && frac >= 0.5) {
      medianLuminance = bin;
      gotP50 = true;
    }
    if (!gotP95 && frac >= 0.95) {
      p95Luminance = bin;
      gotP95 = true;
    }
  }

  const dynamicRange = Math.max(0, p95Luminance - p5Luminance);

  // Color cast analysis (compare mean channel ratios against neutral gray)
  const gray = (meanR + meanG + meanB) / 3 || 1;
  const rbDiff = (meanR - meanB) / gray;
  const gmDiff = (meanG - (meanR + meanB) * 0.5) / gray;
  let colorCast: ColorCastKind = 'neutral';
  if (Math.abs(rbDiff) >= Math.abs(gmDiff) && Math.abs(rbDiff) > 0.14) {
    colorCast = rbDiff > 0 ? 'warm' : 'cool';
  } else if (Math.abs(gmDiff) > 0.11) {
    colorCast = gmDiff > 0 ? 'green' : 'magenta';
  }

  // Fast spatial sharpness (Laplacian energy) & noise estimate (flat-region high-frequency diff)
  let lapSum = 0;
  let lapCount = 0;
  let noiseSum = 0;
  let noiseCount = 0;

  if (width >= 6 && height >= 6) {
    const rowStride = width * 4;
    const stepX = Math.max(1, Math.floor(width / 160));
    const stepY = Math.max(1, Math.floor(height / 160));

    for (let y = 1; y < height - 1; y += stepY) {
      for (let x = 1; x < width - 1; x += stepX) {
        const i = y * rowStride + x * 4;
        const c = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
        const l = 0.299 * rgba[i - 4] + 0.587 * rgba[i - 3] + 0.114 * rgba[i - 2];
        const r = 0.299 * rgba[i + 4] + 0.587 * rgba[i + 5] + 0.114 * rgba[i + 6];
        const u = 0.299 * rgba[i - rowStride] + 0.587 * rgba[i - rowStride + 1] + 0.114 * rgba[i - rowStride + 2];
        const d = 0.299 * rgba[i + rowStride] + 0.587 * rgba[i + rowStride + 1] + 0.114 * rgba[i + rowStride + 2];

        const lap = Math.abs(4 * c - l - r - u - d);
        lapSum += lap;
        lapCount++;

        // Smooth/flat region heuristic for noise estimation
        const localSpan = Math.max(Math.abs(r - l), Math.abs(d - u));
        if (localSpan < 14) {
          noiseSum += lap * 0.25;
          noiseCount++;
        }
      }
    }
  }

  const avgLap = lapCount > 0 ? lapSum / lapCount : 12;
  const sharpnessScore = clamp(Math.round((avgLap / 26) * 100), 0, 100);
  const noiseSigma = clamp(round1(noiseCount > 12 ? noiseSum / noiseCount : avgLap * 0.12), 0, 45);

  const isUnderexposed = medianLuminance < 96 || (meanLuminance < 100 && highlightClipPct < 1.5);
  const isOverexposed = medianLuminance > 176 || highlightClipPct > 12;
  const isLowContrast = dynamicRange < 125;
  const isNoisy = noiseSigma >= 3.2;
  const isSoft = sharpnessScore < 32 && !isNoisy;
  const hasColorCast = colorCast !== 'neutral';

  // Build selective, conservative Smart Enhance plan (never blindly maxes out sliders)
  const rec: LocalImageAdjustments = { ...NEUTRAL_LOCAL_ADJUSTMENTS };
  const detectedIssues: string[] = [];
  const limitations: string[] = [];

  // Target median luminance gently near ~122 for natural photographic look
  const exposureBiasEv = clamp(round1(Math.log2(122 / Math.max(24, medianLuminance))), -1.1, 1.1);

  if (isUnderexposed) {
    detectedIssues.push('Foto escura / subexposta');
    rec.exposure = clamp(Math.round(exposureBiasEv * 22), 6, 26);
    rec.shadows = clamp(Math.round((105 - p5Luminance) * 0.26), 10, 32);
    if (medianLuminance < 70) {
      rec.brightness = 6;
    }
  } else if (isOverexposed) {
    detectedIssues.push('Altas-luzes excessivas / superexposição');
    rec.exposure = clamp(Math.round(exposureBiasEv * 20), -24, -5);
    rec.highlights = clamp(-Math.round(highlightClipPct * 2.1 + 10), -44, -12);
  } else if (highlightClipPct > 4) {
    detectedIssues.push('Áreas muito claras próximas do estouro');
    rec.highlights = clamp(-Math.round(highlightClipPct * 1.4), -28, -8);
  }

  if (shadowClipPct > 8 && rec.shadows < 16) {
    rec.shadows = Math.max(rec.shadows, clamp(Math.round(shadowClipPct * 0.9), 8, 28));
  }

  if (isLowContrast) {
    detectedIssues.push('Baixo contraste tonal');
    rec.contrast = clamp(Math.round((140 - dynamicRange) * 0.22), 6, 20);
    rec.localContrast = clamp(Math.round((135 - dynamicRange) * 0.14), 6, 18);
  } else if (dynamicRange < 165) {
    rec.contrast = 5;
  }

  if (hasColorCast) {
    detectedIssues.push(
      colorCast === 'warm'
        ? 'Dominante de cor quente'
        : colorCast === 'cool'
        ? 'Dominante de cor fria'
        : colorCast === 'green'
        ? 'Dominante esverdeada'
        : 'Dominante magenta'
    );
    rec.whiteBalance = 36;
    rec.colorCorrection = 30;
    if (colorCast === 'warm') rec.temperature = clamp(-Math.round((rbDiff - 0.08) * 35), -14, -4);
    if (colorCast === 'cool') rec.temperature = clamp(Math.round((-rbDiff - 0.08) * 35), 4, 14);
    if (colorCast === 'green') rec.tint = clamp(Math.round((gmDiff - 0.05) * 35), 4, 12);
    if (colorCast === 'magenta') rec.tint = clamp(-Math.round((-gmDiff - 0.05) * 35), -12, -4);
  }

  if (avgSaturation < 0.22 && !isOverexposed) {
    detectedIssues.push('Cores levemente lavadas');
    rec.saturation = 10;
  } else if (avgSaturation > 0.62) {
    rec.saturation = -6;
  }

  if (isNoisy) {
    detectedIssues.push('Ruído digital visível');
    rec.noiseReduction = clamp(Math.round(noiseSigma * 5.8), 14, 48);
    // Keep sharpening conservative when noisy to avoid amplifying grain
    rec.sharpness = 8;
  } else if (isSoft) {
    detectedIssues.push('Nitidez suave / foco leve');
    rec.sharpness = clamp(Math.round((38 - sharpnessScore) * 0.9), 12, 34);
    rec.detailEnhancement = 12;
  } else {
    rec.sharpness = 10;
    rec.detailEnhancement = 6;
  }

  // Honest physical limitations when photographic data is permanently lost
  if (highlightClipPct > 18) {
    limitations.push(
      'Parte das altas-luzes está estourada (branco puro); detalhes perdidos não podem ser reconstruídos sem invenção.'
    );
  }
  if (shadowClipPct > 25) {
    limitations.push(
      'Há áreas muito escuras sem informação registrada; o clareamento será moderado para evitar ruído excessivo.'
    );
  }
  if (sharpnessScore < 14 && !isNoisy) {
    limitations.push(
      'A foto apresenta desfoque severo; a nitidez local melhora contornos, mas não recupera detalhes perdidos de foco.'
    );
  }

  let qualityScore = 88;
  if (isUnderexposed || isOverexposed) qualityScore -= 14;
  if (isLowContrast) qualityScore -= 9;
  if (isNoisy) qualityScore -= Math.min(18, Math.round(noiseSigma * 2.2));
  if (sharpnessScore < 25) qualityScore -= 12;
  if (hasColorCast) qualityScore -= 7;
  if (highlightClipPct > 15) qualityScore -= 8;
  qualityScore = clamp(qualityScore, 12, 98);

  return {
    width,
    height,
    megapixels: round1((width * height) / 1_000_000),
    aspectRatio: height > 0 ? round1(width / height) : 1,
    histogram,
    meanLuminance: round1(meanLuminance),
    medianLuminance: round1(medianLuminance),
    p5Luminance,
    p95Luminance,
    dynamicRange,
    shadowClipPct: round1(shadowClipPct),
    highlightClipPct: round1(highlightClipPct),
    exposureBiasEv,
    meanR: round1(meanR),
    meanG: round1(meanG),
    meanB: round1(meanB),
    avgSaturation: round1(avgSaturation * 100) / 100,
    colorCast,
    noiseSigma,
    sharpnessScore,
    qualityScore,
    isUnderexposed,
    isOverexposed,
    isLowContrast,
    isNoisy,
    isSoft,
    hasColorCast,
    faceRegionsDetected: options.faceRegionsDetected ?? 0,
    detectedIssues,
    limitations,
    recommendedAdjustments: rec,
  };
}
