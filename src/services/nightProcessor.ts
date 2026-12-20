/**
 * Night Assist multi-frame temporal averaging + shadow recovery.
 * Honestly labeled as software Night Assist when hardware long-exposure
 * isn't exposed by the browser camera stack.
 */
export async function captureMultiFrameNight(options: {
  sourceCanvas: HTMLCanvasElement;
  refreshFrame: () => void;
  frameCount?: number;
  intervalMs?: number;
  shadowLift?: number; // 0..1
  onProgress?: (current: number, total: number) => void;
}): Promise<HTMLCanvasElement> {
  const {
    sourceCanvas,
    refreshFrame,
    frameCount = 4,
    intervalMs = 90,
    shadowLift = 0.28,
    onProgress,
  } = options;

  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d', { willReadFrequently: true });
  if (!octx || w < 2 || h < 2) return sourceCanvas;

  const accum = new Float32Array(w * h * 4);
  let captured = 0;

  for (let i = 0; i < frameCount; i++) {
    refreshFrame();
    const sctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    if (sctx) {
      const frame = sctx.getImageData(0, 0, w, h).data;
      for (let p = 0; p < frame.length; p++) {
        accum[p] += frame[p];
      }
      captured += 1;
    }
    onProgress?.(i + 1, frameCount);
    if (i < frameCount - 1) {
      await new Promise((r) => window.setTimeout(r, intervalMs));
    }
  }

  if (captured === 0) return sourceCanvas;

  const result = octx.createImageData(w, h);
  const dst = result.data;
  const inv = 1 / captured;
  const liftGamma = Math.max(0.68, 1 - shadowLift * 0.42);

  for (let i = 0; i < dst.length; i += 4) {
    // Average pixels across frames to suppress random sensor grain
    let r = accum[i] * inv;
    let g = accum[i + 1] * inv;
    let b = accum[i + 2] * inv;

    // Gentle shadow lifting curve preserving bright highlights
    if (shadowLift > 0.02) {
      r = Math.pow(r / 255, liftGamma) * 255;
      g = Math.pow(g / 255, liftGamma) * 255;
      b = Math.pow(b / 255, liftGamma) * 255;
    }

    dst[i] = r > 255 ? 255 : r;
    dst[i + 1] = g > 255 ? 255 : g;
    dst[i + 2] = b > 255 ? 255 : b;
    dst[i + 3] = 255;
  }

  octx.putImageData(result, 0, 0);
  return out;
}
