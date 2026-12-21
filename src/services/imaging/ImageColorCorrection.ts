import type { LocalImageAdjustments } from '../../types/localImaging';

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Estimates gentle gray-world white balance gains while clamping extremes
 * so intentionally warm sunsets or cool scenes stay natural.
 */
function computeWhiteBalanceGains(
  data: Uint8ClampedArray,
  strength0to100: number
): { gr: number; gg: number; gb: number } {
  if (strength0to100 <= 1) return { gr: 1, gg: 1, gb: 1 };

  const totalPx = Math.max(1, data.length >> 2);
  const stridePx = Math.max(1, Math.floor(totalPx / 25_000));
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let n = 0;

  for (let i = 0; i < data.length - 3; i += stridePx * 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Ignore extreme shadows/highlights to avoid skewing white balance
    if (lum > 24 && lum < 236) {
      sumR += r;
      sumG += g;
      sumB += b;
      n++;
    }
  }

  if (n < 16) return { gr: 1, gg: 1, gb: 1 };
  const mr = sumR / n;
  const mg = sumG / n;
  const mb = sumB / n;
  const gray = (mr + mg + mb) / 3;
  const blend = Math.max(0, Math.min(1, strength0to100 / 100));

  const clampGain = (raw: number) => 1 + (Math.max(0.84, Math.min(1.18, raw)) - 1) * blend;
  return {
    gr: clampGain(gray / Math.max(1, mr)),
    gg: clampGain(gray / Math.max(1, mg)),
    gb: clampGain(gray / Math.max(1, mb)),
  };
}

/**
 * Applies exposure, brightness, contrast, highlight recovery, shadow lift,
 * white balance, color correction, temperature, tint, natural saturation
 * (with skin-tone protection), and smooth vignette.
 */
export function applyColorAndToneCorrections(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  adj: LocalImageAdjustments,
  options: { signal?: AbortSignal } = {}
): void {
  const wbStrength = Math.max(adj.whiteBalance || 0, (adj.colorCorrection || 0) * 0.75);
  const { gr, gg, gb } = computeWhiteBalanceGains(data, wbStrength);

  const exposureMult = Math.pow(2, (adj.exposure || 0) / 48);
  const brightnessOffset = (adj.brightness || 0) * 1.15;
  const contrastFactor = 1 + (adj.contrast || 0) / 100;
  const highlightsAdj = (adj.highlights || 0) / 100;
  const shadowsAdj = (adj.shadows || 0) / 100;
  const tempAdj = (adj.temperature || 0) * 0.9;
  const tintAdj = (adj.tint || 0) * 0.7;
  const satDelta = (adj.saturation || 0) / 100;
  const clarityAmt = Math.max(0, Math.min(60, adj.localContrast || 0)) / 100;
  const vignetteStrength = Math.max(0, Math.min(70, adj.vignette || 0)) / 100;

  const hasVignette = vignetteStrength > 0.01 && width > 1 && height > 1;
  const invHalfW = width > 1 ? 2 / width : 1;
  const invHalfH = height > 1 ? 2 / height : 1;
  const stride = width * 4;

  for (let y = 0; y < height; y++) {
    if (options.signal?.aborted && (y & 63) === 0) {
      throw new DOMException('Processamento cancelado.', 'AbortError');
    }
    const ny = hasVignette ? y * invHalfH - 1 : 0;
    const ny2 = ny * ny;
    const row = y * stride;

    for (let x = 0; x < width; x++) {
      const i = row + x * 4;
      let r = data[i] * gr * exposureMult + brightnessOffset;
      let g = data[i + 1] * gg * exposureMult + brightnessOffset;
      let b = data[i + 2] * gb * exposureMult + brightnessOffset;

      // Temperature & tint
      r += tempAdj + tintAdj * 0.35;
      g -= tintAdj * 0.55;
      b -= tempAdj - tintAdj * 0.35;

      // Highlight recovery & shadow lift
      const lum = Math.max(0, Math.min(1, (0.299 * r + 0.587 * g + 0.114 * b) / 255));
      const shadowW = (1 - lum) * (1 - lum);
      const highlightW = lum * lum;
      const toneShift = shadowsAdj * 56 * shadowW + highlightsAdj * 52 * highlightW;
      r += toneShift;
      g += toneShift;
      b += toneShift;

      // Soft midtone contrast + subtle local-tone clarity
      const effContrast =
        contrastFactor + clarityAmt * 0.22 * (1 - Math.abs(lum - 0.5) * 1.65);
      r = (r - 128) * effContrast + 128;
      g = (g - 128) * effContrast + 128;
      b = (b - 128) * effContrast + 128;

      // Vibrance-style saturation with skin-tone protection when boosting
      const postLum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (satDelta !== 0) {
        let effSat = 1 + satDelta;
        if (satDelta > 0) {
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const pxSat = maxC > 1 ? (maxC - minC) / maxC : 0;
          const isSkinLike = r > g && g > b && r - b > 18 && r > 60 && r < 245;
          const protect = isSkinLike ? 0.45 : 1 - pxSat * 0.55;
          effSat = 1 + satDelta * Math.max(0.25, protect);
        }
        r = postLum + (r - postLum) * effSat;
        g = postLum + (g - postLum) * effSat;
        b = postLum + (b - postLum) * effSat;
      }

      if (hasVignette) {
        const nx = x * invHalfW - 1;
        const dist2 = nx * nx + ny2;
        const vig = 1 - vignetteStrength * Math.max(0, Math.min(1, (dist2 - 0.28) * 0.65));
        r *= vig;
        g *= vig;
        b *= vig;
      }

      data[i] = clampByte(r);
      data[i + 1] = clampByte(g);
      data[i + 2] = clampByte(b);
    }
  }
}
