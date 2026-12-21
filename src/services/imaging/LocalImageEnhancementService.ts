import type {
  EnhancementStage,
  ImageAnalysisReport,
  LocalEnhanceResult,
  LocalImageAdjustments,
  LocalMaskRegion,
  LocalUpscaleOptions,
  LocalUpscaleResult,
} from '../../types/localImaging';
import { NEUTRAL_LOCAL_ADJUSTMENTS } from '../../types/localImaging';
import { detectImageProcessingCapabilities, getImagingProfileBudget } from './ImageProcessingCapabilities';
import { analyzeImagePixels } from './ImageAnalysisService';
import {
  drawWithGeometryTransforms,
  runImageAdjustmentPipeline,
} from './ImageAdjustmentPipeline';
import { getUpscaleMethodLabel, resampleImagePixels } from './ImageUpscaling';

export async function decodeImageBlob(blob: Blob): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (!blob || blob.size === 0) {
    throw new Error('Arquivo de imagem vazio ou inválido.');
  }
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      return {
        source: bmp,
        width: bmp.width,
        height: bmp.height,
        cleanup: () => bmp.close(),
      };
    } catch {
      // Fallback to HTMLImageElement if createImageBitmap fails on a WebView quirk
    }
  }
  const url = URL.createObjectURL(blob);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Formato de imagem corrompido ou não suportado.'));
    el.src = url;
  });
  return {
    source: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    cleanup: () => URL.revokeObjectURL(url),
  };
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Falha ao salvar imagem processada.'))),
      mimeType,
      quality
    );
  });
}

function pickSafeOutputMime(sourceBlob: Blob, requested?: 'image/jpeg' | 'image/png' | 'image/webp'): string {
  if (requested) return requested;
  if (sourceBlob.type === 'image/png' || sourceBlob.type === 'image/webp') {
    return sourceBlob.type;
  }
  return 'image/jpeg';
}

function computeSafeProcessingMaxDim(
  width: number,
  height: number,
  maxMegapixels: number
): { maxDim: number | undefined; downscaled: boolean } {
  const mp = (width * height) / 1_000_000;
  if (mp <= maxMegapixels) {
    return { maxDim: undefined, downscaled: false };
  }
  const scale = Math.sqrt(maxMegapixels / mp);
  return {
    maxDim: Math.max(512, Math.round(Math.max(width, height) * scale)),
    downscaled: true,
  };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Processamento cancelado pelo usuário.', 'AbortError');
  }
}

/**
 * Analyzes a photo strictly on-device (0 network requests) and produces histogram,
 * luminance, noise, sharpness, color cast, limitations, and selective Smart Enhance plan.
 */
export async function analyzePhotoLocally(
  sourceBlob: Blob,
  options: { signal?: AbortSignal; faceRegionsDetected?: number } = {}
): Promise<ImageAnalysisReport> {
  throwIfAborted(options.signal);
  const { source, width, height, cleanup } = await decodeImageBlob(sourceBlob);
  try {
    throwIfAborted(options.signal);
    const scale = Math.min(1, 960 / Math.max(width, height));
    const tw = Math.max(1, Math.round(width * scale));
    const th = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D indisponível para análise local.');
    ctx.drawImage(source, 0, 0, tw, th);
    const data = ctx.getImageData(0, 0, tw, th).data;
    const report = analyzeImagePixels(data, tw, th, {
      faceRegionsDetected: options.faceRegionsDetected,
    });
    // Report true source dimensions & megapixels
    report.width = width;
    report.height = height;
    report.megapixels = Math.round((width * height) / 100_000) / 10;
    report.aspectRatio = height > 0 ? Math.round((width / height) * 100) / 100 : 1;
    canvas.width = 0;
    canvas.height = 0;
    return report;
  } finally {
    cleanup();
  }
}

/**
 * VibeVerse Smart Enhance & manual local photo editing orchestrator.
 * Runs 100% locally with ZERO cloud uploads, ZERO API keys, and ZERO network requests.
 */
export async function enhancePhotoLocally(
  sourceBlob: Blob,
  options: {
    mode?: 'smart' | 'manual';
    adjustments?: Partial<LocalImageAdjustments>;
    mask?: LocalMaskRegion | null;
    outputMime?: 'image/jpeg' | 'image/png' | 'image/webp';
    quality?: number;
    signal?: AbortSignal;
    onProgress?: (stage: EnhancementStage, pct: number, label: string) => void;
    faceRegionsDetected?: number;
  } = {}
): Promise<LocalEnhanceResult> {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const mode = options.mode || 'smart';

  options.onProgress?.('loading', 8, 'Carregando foto localmente…');
  throwIfAborted(options.signal);

  const caps = await detectImageProcessingCapabilities();
  const { source, width, height, cleanup } = await decodeImageBlob(sourceBlob);
  const limitations: string[] = [];

  try {
    throwIfAborted(options.signal);
    options.onProgress?.('analyzing', 24, 'Analisando exposição, cor e nitidez…');

    // Analyze on compact proxy for speed without holding extra full-res buffers
    const proxyScale = Math.min(1, 960 / Math.max(width, height));
    const pw = Math.max(1, Math.round(width * proxyScale));
    const ph = Math.max(1, Math.round(height * proxyScale));
    const proxyCanvas = document.createElement('canvas');
    proxyCanvas.width = pw;
    proxyCanvas.height = ph;
    const pCtx = proxyCanvas.getContext('2d', { willReadFrequently: true });
    if (!pCtx) throw new Error('Canvas 2D indisponível neste dispositivo.');
    pCtx.drawImage(source, 0, 0, pw, ph);
    const analysis = analyzeImagePixels(pCtx.getImageData(0, 0, pw, ph).data, pw, ph, {
      faceRegionsDetected: options.faceRegionsDetected,
    });
    analysis.width = width;
    analysis.height = height;
    analysis.megapixels = Math.round((width * height) / 100_000) / 10;
    proxyCanvas.width = 0;
    proxyCanvas.height = 0;
    limitations.push(...analysis.limitations);

    throwIfAborted(options.signal);

    const appliedAdjustments: LocalImageAdjustments =
      mode === 'smart'
        ? { ...analysis.recommendedAdjustments, ...(options.adjustments || {}) }
        : { ...NEUTRAL_LOCAL_ADJUSTMENTS, ...(options.adjustments || {}) };

    // Protect device memory & thermal budget on entry-level or huge captures
    const { maxDim, downscaled } = computeSafeProcessingMaxDim(
      width,
      height,
      caps.maxProcessingMegapixels
    );
    if (downscaled) {
      limitations.push(
        `Foto muito grande (${analysis.megapixels} MP); processada em resolução segura para o perfil ${caps.profile.toUpperCase()} para evitar falta de memória.`
      );
    }

    const workCanvas = drawWithGeometryTransforms(source, width, height, appliedAdjustments, maxDim);
    const outW = workCanvas.width;
    const outH = workCanvas.height;

    // Rescale mask if provided and dimensions differ
    let alignedMask: LocalMaskRegion | null = null;
    if (options.mask && options.mask.width > 0 && options.mask.height > 0) {
      if (options.mask.width === outW && options.mask.height === outH) {
        alignedMask = options.mask;
      } else {
        const mc = document.createElement('canvas');
        mc.width = options.mask.width;
        mc.height = options.mask.height;
        const mctx = mc.getContext('2d');
        if (mctx) {
          mctx.putImageData(
            new ImageData(new Uint8ClampedArray(options.mask.data), options.mask.width, options.mask.height),
            0,
            0
          );
          const sc = document.createElement('canvas');
          sc.width = outW;
          sc.height = outH;
          const sctx = sc.getContext('2d', { willReadFrequently: true });
          if (sctx) {
            sctx.drawImage(mc, 0, 0, outW, outH);
            alignedMask = {
              data: sctx.getImageData(0, 0, outW, outH).data,
              width: outW,
              height: outH,
            };
          }
          sc.width = 0;
          sc.height = 0;
        }
        mc.width = 0;
        mc.height = 0;
      }
    }

    const { outputCanvas, engineUsed } = runImageAdjustmentPipeline({
      sourceCanvas: workCanvas,
      adj: appliedAdjustments,
      preferWebGL2: caps.allowWebGLPipeline,
      denoiseRadius: caps.denoiseRadius,
      allowLocalContrast: caps.allowLocalContrast,
      mask: alignedMask,
      signal: options.signal,
      onStage: (stage) => {
        if (stage === 'denoising') {
          options.onProgress?.('denoising', 48, 'Reduzindo ruído preservando bordas…');
        } else if (stage === 'correcting') {
          options.onProgress?.('correcting', 68, 'Ajustando luz, contraste e cores…');
        } else if (stage === 'sharpening') {
          options.onProgress?.('sharpening', 82, 'Refinando nitidez e detalhes…');
        }
      },
    });

    throwIfAborted(options.signal);
    options.onProgress?.('encoding', 92, 'Salvando cópia em alta qualidade…');

    const outMime = pickSafeOutputMime(sourceBlob, options.outputMime);
    const blob = await canvasToBlobAsync(outputCanvas, outMime, options.quality ?? 0.94);

    // Release temporary GPU/canvas buffers immediately
    outputCanvas.width = 0;
    outputCanvas.height = 0;
    workCanvas.width = 0;
    workCanvas.height = 0;

    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    options.onProgress?.('done', 100, 'Melhoria local concluída!');

    return {
      blob,
      width: outW,
      height: outH,
      mimeType: outMime,
      analysis,
      appliedAdjustments,
      engineUsed,
      profile: caps.profile,
      durationMs: Math.round(endMs - startMs),
      limitations,
      downscaledForMemory: downscaled,
      networkRequestsMade: 0,
    };
  } finally {
    cleanup();
  }
}

/**
 * High-quality traditional resizing (Lanczos-3 / Bicubic / Bilinear) running 100% locally.
 * Explicitly NOT generative AI super-resolution.
 */
export async function upscalePhotoLocally(
  sourceBlob: Blob,
  options: LocalUpscaleOptions
): Promise<LocalUpscaleResult> {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const caps = await detectImageProcessingCapabilities();
  const budget = getImagingProfileBudget(caps.profile);
  const { source, width, height, cleanup } = await decodeImageBlob(sourceBlob);

  try {
    throwIfAborted(options.signal);
    let targetW = Math.max(1, Math.round(width * options.scale));
    let targetH = Math.max(1, Math.round(height * options.scale));

    // Clamp extreme target dimensions safely to avoid crashing WebView memory
    const targetMp = (targetW * targetH) / 1_000_000;
    if (targetMp > budget.maxUpscaleMegapixels) {
      const s = Math.sqrt(budget.maxUpscaleMegapixels / targetMp);
      targetW = Math.max(width, Math.round(targetW * s));
      targetH = Math.max(height, Math.round(targetH * s));
    }

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = width;
    srcCanvas.height = height;
    const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (!sCtx) throw new Error('Canvas 2D indisponível para redimensionamento.');
    sCtx.drawImage(source, 0, 0, width, height);
    const srcPixels = sCtx.getImageData(0, 0, width, height).data;
    srcCanvas.width = 0;
    srcCanvas.height = 0;

    const resizedPixels = resampleImagePixels(
      srcPixels,
      width,
      height,
      targetW,
      targetH,
      options.algorithm,
      { postSharpen: options.postSharpen ?? 12, signal: options.signal }
    );

    const outCanvas = document.createElement('canvas');
    outCanvas.width = targetW;
    outCanvas.height = targetH;
    const oCtx = outCanvas.getContext('2d');
    if (!oCtx) throw new Error('Falha ao criar canvas de saída.');
    oCtx.putImageData(new ImageData(new Uint8ClampedArray(resizedPixels), targetW, targetH), 0, 0);

    const outMime = pickSafeOutputMime(sourceBlob, options.outputMime);
    const blob = await canvasToBlobAsync(outCanvas, outMime, options.quality ?? 0.94);
    outCanvas.width = 0;
    outCanvas.height = 0;

    const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      blob,
      sourceWidth: width,
      sourceHeight: height,
      width: targetW,
      height: targetH,
      mimeType: outMime,
      algorithm: options.algorithm,
      methodLabel: getUpscaleMethodLabel(options.algorithm),
      isGenerativeAI: false,
      durationMs: Math.round(endMs - startMs),
      networkRequestsMade: 0,
    };
  } finally {
    cleanup();
  }
}

/**
 * Applies a simple radial background bokeh/blur locally using Canvas 2D
 * (non-destructive, zero network calls; uses user-supplied portrait mask when available).
 */
export async function applyLocalBackgroundBlur(
  sourceBlob: Blob,
  blurRadiusPx = 12,
  subjectMask?: LocalMaskRegion | null
): Promise<{ blob: Blob; width: number; height: number; mimeType: string }> {
  const { source, width, height, cleanup } = await decodeImageBlob(sourceBlob);
  try {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');

    // Blurred background layer
    ctx.save();
    ctx.filter = `blur(${Math.max(2, Math.min(28, blurRadiusPx))}px)`;
    ctx.drawImage(source, 0, 0, width, height);
    ctx.restore();

    // Sharp foreground layer clipped by subject mask (or gentle centered portrait ellipse fallback)
    const fg = document.createElement('canvas');
    fg.width = width;
    fg.height = height;
    const fCtx = fg.getContext('2d');
    if (fCtx) {
      fCtx.drawImage(source, 0, 0, width, height);
      fCtx.globalCompositeOperation = 'destination-in';
      if (subjectMask && subjectMask.width > 0 && subjectMask.height > 0) {
        const mc = document.createElement('canvas');
        mc.width = subjectMask.width;
        mc.height = subjectMask.height;
        const mCtx = mc.getContext('2d');
        if (mCtx) {
          mCtx.putImageData(
            new ImageData(
              new Uint8ClampedArray(subjectMask.data),
              subjectMask.width,
              subjectMask.height
            ),
            0,
            0
          );
          fCtx.drawImage(mc, 0, 0, width, height);
        }
        mc.width = 0;
        mc.height = 0;
      } else {
        const grad = fCtx.createRadialGradient(
          width * 0.5,
          height * 0.44,
          Math.min(width, height) * 0.18,
          width * 0.5,
          height * 0.48,
          Math.max(width, height) * 0.46
        );
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.65, 'rgba(255,255,255,0.92)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        fCtx.fillStyle = grad;
        fCtx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(fg, 0, 0);
    }
    fg.width = 0;
    fg.height = 0;

    const outMime = pickSafeOutputMime(sourceBlob);
    const blob = await canvasToBlobAsync(out, outMime, 0.94);
    out.width = 0;
    out.height = 0;
    return { blob, width, height, mimeType: outMime };
  } finally {
    cleanup();
  }
}
