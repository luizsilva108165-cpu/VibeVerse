/**
 * Edge-preserving bilateral/luminance-weighted noise reduction.
 * Runs 100% locally on RGBA pixel buffers, preserving edges, hair, and natural skin texture.
 */
export function applyEdgePreservingNoiseReduction(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  strength0to80: number,
  options: { radius?: 1 | 2; signal?: AbortSignal } = {}
): void {
  const s = Math.max(0, Math.min(80, strength0to80));
  if (s < 3 || width < 3 || height < 3) return;

  const norm = s / 80;
  const blend = Math.min(0.68, 0.14 + norm * 0.56);
  const rangeThreshold = 18 + norm * 32;
  const invRange = 1 / rangeThreshold;
  const radius = options.radius === 2 && width >= 5 && height >= 5 && width * height <= 6_000_000 ? 2 : 1;

  const src = new Uint8ClampedArray(data);
  const stride = width * 4;

  // Offsets chosen for fast cache-friendly edge-aware smoothing
  const offsets: Array<[number, number, number]> =
    radius === 2
      ? [
          [-1, 0, 1.0],
          [1, 0, 1.0],
          [0, -1, 1.0],
          [0, 1, 1.0],
          [-1, -1, 0.7],
          [1, -1, 0.7],
          [-1, 1, 0.7],
          [1, 1, 0.7],
          [-2, 0, 0.45],
          [2, 0, 0.45],
          [0, -2, 0.45],
          [0, 2, 0.45],
        ]
      : [
          [-1, 0, 1.0],
          [1, 0, 1.0],
          [0, -1, 1.0],
          [0, 1, 1.0],
        ];

  for (let y = radius; y < height - radius; y++) {
    if (options.signal?.aborted && (y & 31) === 0) {
      throw new DOMException('Processamento cancelado.', 'AbortError');
    }
    const row = y * stride;
    for (let x = radius; x < width - radius; x++) {
      const i = row + x * 4;
      const r0 = src[i];
      const g0 = src[i + 1];
      const b0 = src[i + 2];
      const l0 = r0 * 0.299 + g0 * 0.587 + b0 * 0.114;

      let sr = r0;
      let sg = g0;
      let sb = b0;
      let sw = 1;

      for (let k = 0; k < offsets.length; k++) {
        const [dx, dy, spatialW] = offsets[k];
        const j = i + dy * stride + dx * 4;
        const nr = src[j];
        const ng = src[j + 1];
        const nb = src[j + 2];
        const nl = nr * 0.299 + ng * 0.587 + nb * 0.114;
        const diff = Math.abs(nl - l0);
        if (diff < rangeThreshold) {
          const w = spatialW * (1 - diff * invRange);
          sr += nr * w;
          sg += ng * w;
          sb += nb * w;
          sw += w;
        }
      }

      data[i] = r0 + (sr / sw - r0) * blend;
      data[i + 1] = g0 + (sg / sw - g0) * blend;
      data[i + 2] = b0 + (sb / sw - b0) * blend;
    }
  }
}
