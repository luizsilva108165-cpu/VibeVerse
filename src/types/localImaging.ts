export type ImagingProfileId = 'low' | 'balanced' | 'high' | 'flagship';

export type ImagingEngineKind = 'webgl2' | 'canvas2d';

export type EnhancementStage =
  | 'idle'
  | 'loading'
  | 'analyzing'
  | 'denoising'
  | 'correcting'
  | 'sharpening'
  | 'encoding'
  | 'done'
  | 'cancelled'
  | 'error';

export type ColorCastKind = 'neutral' | 'warm' | 'cool' | 'green' | 'magenta';

export type UpscaleAlgorithm = 'lanczos3' | 'bicubic' | 'bilinear';

export interface LocalImageAdjustments {
  /** Exposure offset in EV-like units (-50 .. +50) */
  exposure: number;
  /** Linear brightness offset (-40 .. +40) */
  brightness: number;
  /** Midtone contrast (-40 .. +50) */
  contrast: number;
  /** Highlight recovery / boost (-60 .. +40) */
  highlights: number;
  /** Shadow lift / deepening (-40 .. +60) */
  shadows: number;
  /** Auto gray-world white balance strength (0 .. 100) */
  whiteBalance: number;
  /** Automatic color cast correction strength (0 .. 100) */
  colorCorrection: number;
  /** Natural vibrance/saturation (-60 .. +50) */
  saturation: number;
  /** Luminance-only unsharp mask sharpening (0 .. 80) */
  sharpness: number;
  /** Edge-preserving noise reduction (0 .. 80) */
  noiseReduction: number;
  /** Midtone local contrast / clarity (0 .. 60) */
  localContrast: number;
  /** Color temperature (-40 cool .. +40 warm) */
  temperature: number;
  /** Green/magenta tint (-35 .. +35) */
  tint: number;
  /** Corner darkening vignette (0 .. 70) */
  vignette: number;
  /** Fine micro-detail enhancement (0 .. 60) */
  detailEnhancement: number;
  /** Optional clockwise rotation in degrees */
  rotation: 0 | 90 | 180 | 270;
  /** Horizontal flip toggle */
  flipHorizontal: boolean;
  /** Normalized crop rectangle (0..1) */
  crop?: { x: number; y: number; w: number; h: number } | null;
}

export interface ImagingProcessingCapabilities {
  platform: 'android' | 'ios' | 'harmonyos' | 'web';
  profile: ImagingProfileId;
  webgl2Supported: boolean;
  webglSupported: boolean;
  canvas2dSupported: boolean;
  offscreenCanvasSupported: boolean;
  webWorkerSupported: boolean;
  maxTextureSize: number;
  maxProcessingMegapixels: number;
  denoiseRadius: 1 | 2;
  allowLocalContrast: boolean;
  allowWebGLPipeline: boolean;
  likelySoftwareRenderer: boolean;
  localFaceModelAvailable: boolean;
  localSegmenterAvailable: boolean;
  memoryBudgetMb: number | null;
  thermalStatus: string;
}

export interface ImageAnalysisReport {
  width: number;
  height: number;
  megapixels: number;
  aspectRatio: number;
  /** 256-bin normalized luminance histogram (sums to 1) */
  histogram: number[];
  meanLuminance: number; // 0..255
  medianLuminance: number; // 0..255
  p5Luminance: number;
  p95Luminance: number;
  dynamicRange: number; // p95 - p5
  shadowClipPct: number; // % pixels <= 6
  highlightClipPct: number; // % pixels >= 249
  exposureBiasEv: number; // estimated EV offset needed (-1.2 .. +1.2)
  meanR: number;
  meanG: number;
  meanB: number;
  avgSaturation: number; // 0..1
  colorCast: ColorCastKind;
  noiseSigma: number; // 0..45 approximate high-frequency noise estimate
  sharpnessScore: number; // 0..100 relative Laplacian score
  qualityScore: number; // 1..100 overall technical score
  isUnderexposed: boolean;
  isOverexposed: boolean;
  isLowContrast: boolean;
  isNoisy: boolean;
  isSoft: boolean;
  hasColorCast: boolean;
  faceRegionsDetected: number;
  detectedIssues: string[];
  limitations: string[];
  recommendedAdjustments: LocalImageAdjustments;
}

export interface ParsedCommandItem {
  phrase: string;
  label: string;
  intensity: 'subtle' | 'moderate' | 'strong';
  patch: Partial<LocalImageAdjustments>;
}

export interface ParsedLocalCommand {
  ok: boolean;
  adjustmentsPatch: Partial<LocalImageAdjustments>;
  matchedCommands: ParsedCommandItem[];
  unsupportedGenerativeRequests: string[];
  unmatchedSegments: string[];
  summary: string;
  requiresRephrase: boolean;
}

export interface LocalEnhanceResult {
  blob: Blob;
  width: number;
  height: number;
  mimeType: string;
  analysis: ImageAnalysisReport;
  appliedAdjustments: LocalImageAdjustments;
  engineUsed: ImagingEngineKind;
  profile: ImagingProfileId;
  durationMs: number;
  limitations: string[];
  downscaledForMemory: boolean;
  networkRequestsMade: 0;
}

export interface LocalUpscaleOptions {
  scale: 1.5 | 2 | 3;
  algorithm: UpscaleAlgorithm;
  postSharpen?: number; // 0..40
  outputMime?: 'image/jpeg' | 'image/png' | 'image/webp';
  quality?: number;
  signal?: AbortSignal;
}

export interface LocalUpscaleResult {
  blob: Blob;
  sourceWidth: number;
  sourceHeight: number;
  width: number;
  height: number;
  mimeType: string;
  algorithm: UpscaleAlgorithm;
  methodLabel: string;
  isGenerativeAI: false;
  durationMs: number;
  networkRequestsMade: 0;
}

export interface LocalMaskRegion {
  /** Alpha/intensity mask PNG/Canvas dimensions match target image */
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export const NEUTRAL_LOCAL_ADJUSTMENTS: LocalImageAdjustments = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whiteBalance: 0,
  colorCorrection: 0,
  saturation: 0,
  sharpness: 0,
  noiseReduction: 0,
  localContrast: 0,
  temperature: 0,
  tint: 0,
  vignette: 0,
  detailEnhancement: 0,
  rotation: 0,
  flipHorizontal: false,
  crop: null,
};
