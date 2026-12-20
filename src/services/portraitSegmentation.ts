import { FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';
import type { PortraitBlurLevel } from '../types';

export type SegmentationStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

const LOCAL_WASM_ROOT = '/mediapipe/wasm';
const LOCAL_MODEL_PATH = '/mediapipe/models/selfie_segmenter.tflite';
const CDN_WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const CDN_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

const BLUR_PX_BY_LEVEL: Record<PortraitBlurLevel, number> = {
  subtle: 7,
  medium: 14,
  strong: 22,
};

/**
 * Real person segmentation using MediaPipe Image Segmenter (selfie_segmenter).
 * Optimized with zero per-frame canvas/ImageData allocations and offline-first local WASM/model loading.
 * Works cleanly on devices without a ToF or depth sensor.
 */
export class PortraitSegmenterService {
  private segmenter: ImageSegmenter | null = null;
  private status: SegmentationStatus = 'idle';
  private initPromise: Promise<SegmentationStatus> | null = null;

  // Persistent scratch buffers — reused across frames to eliminate GC spikes on Android
  private maskCanvas: HTMLCanvasElement | null = null;
  private maskImageData: ImageData | null = null;
  private blurCanvas: HTMLCanvasElement | null = null;
  private fgCanvas: HTMLCanvasElement | null = null;
  private lastMaskTimestamp = -1;
  private hasCachedMask = false;

  getStatus(): SegmentationStatus {
    return this.status;
  }

  async initialize(): Promise<SegmentationStatus> {
    if (this.segmenter) return 'ready';
    if (this.initPromise) return this.initPromise;

    this.status = 'loading';
    this.initPromise = (async () => {
      try {
        let wasmRoot = LOCAL_WASM_ROOT;
        try {
          const probe = await fetch(`${LOCAL_WASM_ROOT}/vision_wasm_internal.js`, { method: 'HEAD' });
          if (!probe.ok) wasmRoot = CDN_WASM_ROOT;
        } catch {
          wasmRoot = CDN_WASM_ROOT;
        }

        let modelPath = LOCAL_MODEL_PATH;
        try {
          const probe = await fetch(LOCAL_MODEL_PATH, { method: 'HEAD' });
          if (!probe.ok) modelPath = CDN_MODEL_PATH;
        } catch {
          modelPath = CDN_MODEL_PATH;
        }

        const vision = await FilesetResolver.forVisionTasks(wasmRoot);
        try {
          this.segmenter = await ImageSegmenter.createFromOptions(vision, {
            baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' },
            runningMode: 'VIDEO',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        } catch {
          this.segmenter = await ImageSegmenter.createFromOptions(vision, {
            baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' },
            runningMode: 'VIDEO',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          });
        }
        this.status = 'ready';
        return 'ready';
      } catch {
        this.status = 'unavailable';
        return 'unavailable';
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  /**
   * Composites a sharp subject over a blurred background onto `targetCanvas`.
   * Optional `minInferenceIntervalMs` allows reusing the last mask smoothly between inference ticks.
   */
  applyPortraitBlur(options: {
    sourceCanvas: HTMLCanvasElement;
    targetCanvas: HTMLCanvasElement;
    videoElement: HTMLVideoElement;
    timestampMs: number;
    level: PortraitBlurLevel;
    minInferenceIntervalMs?: number;
    blurScale?: number;
  }): boolean {
    const {
      sourceCanvas,
      targetCanvas,
      videoElement,
      timestampMs,
      level,
      minInferenceIntervalMs = 33,
      blurScale = 0.5,
    } = options;
    if (!this.segmenter || this.status !== 'ready') return false;

    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    if (w < 8 || h < 8) return false;

    try {
      const shouldRunInference =
        !this.hasCachedMask || timestampMs - this.lastMaskTimestamp >= minInferenceIntervalMs;

      if (shouldRunInference) {
        const result = this.segmenter.segmentForVideo(videoElement, timestampMs);
        const mask = result.confidenceMasks?.[0];
        if (!mask) {
          result.close?.();
          if (!this.hasCachedMask) return false;
        } else {
          const mw = mask.width;
          const mh = mask.height;
          const data = mask.getAsFloat32Array();

          if (!this.maskCanvas) this.maskCanvas = document.createElement('canvas');
          if (this.maskCanvas.width !== mw || this.maskCanvas.height !== mh) {
            this.maskCanvas.width = mw;
            this.maskCanvas.height = mh;
            this.maskImageData = null;
          }
          const mctx = this.maskCanvas.getContext('2d');
          if (!mctx) {
            result.close?.();
            return false;
          }

          if (!this.maskImageData || this.maskImageData.width !== mw || this.maskImageData.height !== mh) {
            this.maskImageData = mctx.createImageData(mw, mh);
          }
          const px = this.maskImageData.data;
          for (let i = 0; i < data.length; i++) {
            const feathered = Math.max(0, Math.min(1, (data[i] - 0.35) / 0.35));
            const di = i * 4;
            px[di] = 255;
            px[di + 1] = 255;
            px[di + 2] = 255;
            px[di + 3] = (feathered * 255) | 0;
          }
          mctx.putImageData(this.maskImageData, 0, 0);
          result.close?.();
          this.lastMaskTimestamp = timestampMs;
          this.hasCachedMask = true;
        }
      }

      if (!this.maskCanvas || !this.hasCachedMask) return false;

      const safeScale = Math.max(0.2, Math.min(1, blurScale));
      const bw = Math.max(64, Math.round(w * safeScale));
      const bh = Math.max(64, Math.round(h * safeScale));
      if (!this.blurCanvas) this.blurCanvas = document.createElement('canvas');
      if (this.blurCanvas.width !== bw || this.blurCanvas.height !== bh) {
        this.blurCanvas.width = bw;
        this.blurCanvas.height = bh;
      }
      const bctx = this.blurCanvas.getContext('2d');
      if (!bctx) return false;

      const blurPx = (BLUR_PX_BY_LEVEL[level] ?? 14) * safeScale;
      bctx.save();
      bctx.clearRect(0, 0, bw, bh);
      bctx.filter = `blur(${blurPx.toFixed(1)}px)`;
      bctx.drawImage(
        sourceCanvas,
        -blurPx * 0.45,
        -blurPx * 0.45,
        bw + blurPx * 0.9,
        bh + blurPx * 0.9
      );
      bctx.restore();

      // Reuse persistent foreground scratch canvas instead of allocating every frame
      if (!this.fgCanvas) this.fgCanvas = document.createElement('canvas');
      if (this.fgCanvas.width !== w || this.fgCanvas.height !== h) {
        this.fgCanvas.width = w;
        this.fgCanvas.height = h;
      }
      const fctx = this.fgCanvas.getContext('2d');
      if (!fctx) return false;

      fctx.save();
      fctx.globalCompositeOperation = 'source-over';
      fctx.clearRect(0, 0, w, h);
      fctx.drawImage(sourceCanvas, 0, 0);
      fctx.globalCompositeOperation = 'destination-in';
      fctx.drawImage(this.maskCanvas, 0, 0, w, h);
      fctx.restore();

      if (targetCanvas.width !== w || targetCanvas.height !== h) {
        targetCanvas.width = w;
        targetCanvas.height = h;
      }
      const tctx = targetCanvas.getContext('2d');
      if (!tctx) return false;

      tctx.clearRect(0, 0, w, h);
      tctx.drawImage(this.blurCanvas, 0, 0, w, h);
      tctx.drawImage(this.fgCanvas, 0, 0);
      return true;
    } catch {
      return false;
    }
  }

  releaseScratchBuffers(): void {
    if (this.maskCanvas) {
      this.maskCanvas.width = 0;
      this.maskCanvas.height = 0;
      this.maskCanvas = null;
    }
    if (this.blurCanvas) {
      this.blurCanvas.width = 0;
      this.blurCanvas.height = 0;
      this.blurCanvas = null;
    }
    if (this.fgCanvas) {
      this.fgCanvas.width = 0;
      this.fgCanvas.height = 0;
      this.fgCanvas = null;
    }
    this.maskImageData = null;
    this.hasCachedMask = false;
  }

  dispose(): void {
    try {
      this.segmenter?.close();
    } catch {
      // Ignore dispose errors
    }
    this.segmenter = null;
    this.status = 'idle';
    this.maskCanvas = null;
    this.maskImageData = null;
    this.blurCanvas = null;
    this.fgCanvas = null;
    this.hasCachedMask = false;
    this.lastMaskTimestamp = -1;
  }
}
