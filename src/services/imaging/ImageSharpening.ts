function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Luminance-only unsharp mask + gentle micro-detail enhancement.
 * Applies edge thresholding to avoid amplifying flat-area sensor noise or creating chromatic halos.
 */
export function applyNaturalSharpeningAndDetail(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sharpness0to80: number,
  detail0to60 = 0,
  options: { signal?: AbortSignal } = {}
): void {
  const s = Math.max(0, Math.min(80, sharpness0to80));
  const d = Math.max(0, Math.min(60, detail0to60));
  if ((s < 2 && d < 2) || width < 3 || height < 3) return;

  const base = new Uint8ClampedArray(data);
  const stride = width * 4;
  const sharpGain = (s / 80) * 0.92;
  const detailGain = (d / 60) * 0.45;
  const threshold = d > 10 ? 1.2 : 2.0;

  for (let y = 1; y < height - 1; y++) {
    if (options.signal?.aborted && (y & 63) === 0) {
      throw new DOMException('Processamento cancelado.', 'AbortError');
    }
    const row = y * stride;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x * 4;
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
      const absEdge = Math.abs(edge);
      if (absEdge <= threshold) continue;

      // Fine edges get sharpening; gentle mid-frequency texture gets subtle micro-detail lift
      const fine = absEdge >= 3 ? edge * sharpGain : 0;
      const micro = absEdge < 18 ? edge * detailGain : edge * detailGain * 0.35;
      const delta = Math.max(-28, Math.min(28, fine + micro));

      data[i] = clampByte(r0 + delta);
      data[i + 1] = clampByte(g0 + delta);
      data[i + 2] = clampByte(b0 + delta);
    }
  }
}
