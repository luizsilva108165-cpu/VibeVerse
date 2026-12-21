export type AIPhotoOperationMode = 'enhance' | 'restore' | 'upscale' | 'edit' | 'analyze';

export type AIPhotoResolutionTier = 'source' | '1K' | '2K' | '4K' | '8K';

export type AIMaskTool = 'none' | 'brush' | 'circle' | 'rect';

export type PostCaptureEnhanceStatus =
  | 'hidden'
  | 'visible'
  | 'processing'
  | 'success'
  | 'unavailable'
  | 'error'
  | 'dismissed';

export interface AIPhotoAdjustmentPlan {
  exposure: number;       // -35 .. +35
  contrast: number;       // -30 .. +35
  highlights: number;     // -45 .. +25
  shadows: number;        // -15 .. +45
  temperature: number;    // -30 .. +30
  tint: number;           // -20 .. +20
  saturation: number;     // -25 .. +25
  clarity: number;        // 0 .. 45
  sharpness: number;      // 0 .. 60
  denoiseStrength: number; // 0 .. 60
  whiteBalanceNote: string;
  qualityScore: number;   // 1 .. 100
  detectedIssues: string[];
}

export interface AIPhotoSuggestion {
  id: string;
  label: string;
  prompt: string;
  category: 'lighting' | 'color' | 'clarity' | 'noise' | 'composition' | 'background' | 'object';
  reason: string;
  requiresGenerativeModel: boolean;
}

export interface AIPhotoAnalysisResult {
  summary: string;
  sceneType: string;
  isPortrait: boolean;
  adjustmentPlan: AIPhotoAdjustmentPlan;
  suggestions: AIPhotoSuggestion[];
  modelUsed: string;
  generativeAvailable: boolean;
  sourceWidth?: number;
  sourceHeight?: number;
}

export interface AIPhotoCapabilities {
  aiConfigured: boolean;
  analysisModel: string;
  fastImageModel: string;
  proImageModel: string;
  generativeImageEnabled: boolean;
  upscaleEnabled: boolean;
  maxUploadBytes: number;
  allowedMimeTypes: string[];
  authMode: 'firebase-bearer-optional' | 'firebase-bearer-required';
}

export interface AIPhotoEditResponse {
  ok: boolean;
  kind: 'generative-image' | 'parametric-plan';
  modelUsed: string;
  summary: string;
  mimeType?: string;
  imageBase64?: string;
  width?: number;
  height?: number;
  adjustmentPlan?: Partial<AIPhotoAdjustmentPlan>;
  interactionId?: string;
  isGeneratedDetails: boolean;
  error?: string;
  code?: string;
  paidKeyRequired?: boolean;
}

export type AIPhotoVersionKind =
  | 'original'
  | 'enhanced-local'
  | 'enhanced-ai'
  | 'generative-edit'
  | 'upscale';

export interface AIPhotoVersionRecord {
  id: string;
  rootMediaId: string;
  parentVersionId: string | null;
  mediaId: string;
  kind: AIPhotoVersionKind;
  label: string;
  prompt?: string;
  modelUsed?: string;
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  isGeneratedDetails: boolean;
}
