import type { LocalImageAdjustments, UpscaleAlgorithm } from '../../types/localImaging';
import { analyzeImagePixels } from './ImageAnalysisService';
import { processImagePixelsCPU } from './ImageAdjustmentPipeline';
import { resampleImagePixels } from './ImageUpscaling';

export type ImagingWorkerRequest =
  | {
      id: string;
      kind: 'analyze';
      buffer: ArrayBuffer;
      width: number;
      height: number;
    }
  | {
      id: string;
      kind: 'process';
      buffer: ArrayBuffer;
      width: number;
      height: number;
      adjustments: LocalImageAdjustments;
      denoiseRadius: 1 | 2;
      allowLocalContrast: boolean;
    }
  | {
      id: string;
      kind: 'upscale';
      buffer: ArrayBuffer;
      width: number;
      height: number;
      dstWidth: number;
      dstHeight: number;
      algorithm: UpscaleAlgorithm;
      postSharpen: number;
    };

export type ImagingWorkerResponse =
  | { id: string; ok: true; kind: 'analyze'; report: ReturnType<typeof analyzeImagePixels> }
  | { id: string; ok: true; kind: 'process'; buffer: ArrayBuffer; width: number; height: number }
  | { id: string; ok: true; kind: 'upscale'; buffer: ArrayBuffer; width: number; height: number }
  | { id: string; ok: false; error: string };

if (typeof self !== 'undefined' && typeof (self as unknown as Worker).postMessage === 'function') {
  self.onmessage = (event: MessageEvent<ImagingWorkerRequest>) => {
    const req = event.data;
    try {
      const pixels = new Uint8ClampedArray(req.buffer);
      if (req.kind === 'analyze') {
        const report = analyzeImagePixels(pixels, req.width, req.height);
        self.postMessage({ id: req.id, ok: true, kind: 'analyze', report } satisfies ImagingWorkerResponse);
        return;
      }
      if (req.kind === 'process') {
        processImagePixelsCPU(pixels, req.width, req.height, req.adjustments, {
          denoiseRadius: req.denoiseRadius,
          allowLocalContrast: req.allowLocalContrast,
        });
        const outBuf = pixels.buffer;
        self.postMessage(
          { id: req.id, ok: true, kind: 'process', buffer: outBuf, width: req.width, height: req.height } satisfies ImagingWorkerResponse,
          { transfer: [outBuf] }
        );
        return;
      }
      if (req.kind === 'upscale') {
        const out = resampleImagePixels(
          pixels,
          req.width,
          req.height,
          req.dstWidth,
          req.dstHeight,
          req.algorithm,
          { postSharpen: req.postSharpen }
        );
        const outBuf = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
        self.postMessage(
          {
            id: req.id,
            ok: true,
            kind: 'upscale',
            buffer: outBuf,
            width: req.dstWidth,
            height: req.dstHeight,
          } satisfies ImagingWorkerResponse,
          { transfer: [outBuf] }
        );
      }
    } catch (err) {
      self.postMessage({
        id: req.id,
        ok: false,
        error: err instanceof Error ? err.message : 'Erro no processamento local.',
      } satisfies ImagingWorkerResponse);
    }
  };
}
