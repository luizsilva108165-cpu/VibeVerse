export type ARCategoryId =
  | 'recommended'
  | 'realistic-ar'
  | 'stylized'
  | 'animals'
  | 'funny'
  | 'distortion'
  | 'fantasy'
  | 'masks'
  | 'accessories'
  | 'jewelry'
  | 'interactive'
  | 'beauty';

export type ARRenderLayer =
  | 'puppy'
  | 'cat'
  | 'bunny'
  | 'bear'
  | 'fox'
  | 'mouse'
  | 'tiger'
  | 'glasses'
  | 'sunglasses'
  | 'flower-crown'
  | 'royal-crown'
  | 'butterflies'
  | 'fairy-glow'
  | 'angel-halo'
  | 'magic-sparkles'
  | 'editorial-mask'
  | 'smile-hearts'
  | 'tongue-trigger'
  | 'blink-stars'
  | 'beauty-glow'
  | 'alien-skin'
  | 'heart-glasses'
  | 'butterfly-cheeks'
  | 'star-freckles'
  | 'rose-blush'
  | 'lip-color'
  | 'winged-eyeliner'
  | 'crystal-tiara'
  | 'floating-hearts'
  | 'cyber-visor'
  | 'graphic-face-paint'
  | 'fantasy-fairy'
  // Phase 63844: Real 3D PBR accessories (rendered via ThreeAROverlayRenderer)
  | 'three-d-accessory'
  // Phase 63844: Beauty, makeup & skin shader layers
  | 'glass-skin-glow'
  | 'soft-dewy-makeup'
  | 'natural-peach-blush'
  | 'rose-pink-blush'
  | 'berry-blush'
  | 'soft-glam-makeup'
  | 'korean-natural-makeup'
  | 'elegant-winged-eyeliner'
  | 'smoky-eye-makeup'
  | 'metallic-eye-makeup'
  | 'natural-lip-tint'
  | 'glossy-lip-effect'
  | 'cherry-lip-color'
  | 'pearl-highlight'
  | 'star-freckle-makeup'
  | 'soft-sun-kissed-makeup';

export type ARWarpMode =
  | 'none'
  | 'big-eyes'
  | 'tiny-mouth'
  | 'big-head'
  | 'tiny-face'
  | 'giant-nose'
  | 'long-chin'
  | 'wide-mouth'
  | 'face-stretch'
  | 'wide-face'
  | 'narrow-face'
  | 'alien-face'
  | 'spherical-warp'
  | 'inflated-cheeks';

export type ARExpressionTrigger =
  | 'smile'
  | 'mouthOpen'
  | 'blinkLeft'
  | 'blinkRight'
  | 'bothBlink'
  | 'eyebrowsRaised'
  | 'kiss';

export type ARMediaSupport = 'live-camera' | 'imported-photo' | 'imported-video';

export interface ARCategoryMeta {
  id: ARCategoryId;
  name: string;
  description: string;
}

export interface ARLens {
  id: string;
  name: string;
  description: string;
  category: Exclude<ARCategoryId, 'recommended'>;
  recommended?: boolean;
  thumbnailImage: string;
  thumbnailLabel: string;
  badge?: string;
  requiresFaceTracking: boolean;
  maxFaces: number;
  layers: ARRenderLayer[];
  warpMode: ARWarpMode;
  defaultIntensity: number; // 0 to 100
  supportsIntensity: boolean;
  triggers: ARExpressionTrigger[];
  compatibleMedia: ARMediaSupport[];
  availability: 'live' | 'partial' | 'external-sdk';
  availabilityNote?: string;
  recommendedFilterId?: string;
  /** Phase 63844: distinguishes true 3D PBR lenses from intentionally stylized graphic effects */
  styleMode?: 'realistic-ar' | 'stylized-graphic';
  /** Phase 63844: identifier for procedural 3D PBR model in accessoryGeometryFactory */
  threeDModelId?: string;
}

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
}

export interface FaceExpressionState {
  smile: number;           // 0 to 1
  mouthOpen: number;       // 0 to 1
  blinkLeft: number;       // 0 to 1
  blinkRight: number;      // 0 to 1
  bothEyesBlink: number;   // 0 to 1
  eyebrowsRaised: number;  // 0 to 1
  kiss: number;            // 0 to 1
}

export interface FacePose {
  roll: number;            // radians (head tilt)
  yaw: number;             // approx -1 to 1 (left/right turn)
  pitch: number;           // approx -1 to 1 (up/down nod)
  centerX: number;         // normalized 0..1
  centerY: number;         // normalized 0..1
  faceWidth: number;       // normalized 0..1
  faceHeight: number;      // normalized 0..1
  eyeDistance: number;     // normalized 0..1
}

export interface TrackedFace {
  id: number;
  landmarks: NormalizedLandmark[];
  expressions: FaceExpressionState;
  pose: FacePose;
  /** Column-major 4x4 transformation matrix emitted by MediaPipe FaceLandmarker when supported */
  transformationMatrix?: number[];
  /** 'matrix' when true 4x4 pose matrix was emitted; 'landmarks' when estimated from geometry */
  poseSource?: 'matrix' | 'landmarks';
  /** Estimated tracking confidence (0..1) */
  confidence?: number;
  timestampMs?: number;
}

export type AREngineStatus =
  | 'idle'
  | 'loading-model'
  | 'ready'
  | 'tracking'
  | 'no-face'
  | 'unavailable'
  | 'error';

export interface ARProviderInfo {
  id: 'mediapipe-face-landmarker' | 'snap-camera-kit';
  name: string;
  available: boolean;
  note: string;
}

export interface ARTrackingDiagnostics {
  providerId: ARProviderInfo['id'];
  status: AREngineStatus;
  delegate: 'GPU' | 'CPU' | 'none';
  wasmSource: 'local' | 'cdn' | 'none';
  modelSource: 'local' | 'cdn' | 'none';
  tofRequired: false;
  depthSensorAvailable: boolean;
  blendshapesSupported: boolean;
  lastError: string | null;
  initDurationMs: number;
  lastInferenceMs: number;
  trackedFaces: number;
  /** Phase 63844 tracking diagnostics */
  poseMatrixEnabled?: boolean;
  poseSource?: 'matrix' | 'landmarks' | 'none';
  trackingFps?: number;
  smoothingFilter?: 'one-euro' | 'ema';
  lastFrameResolution?: string;
}

export interface ARProvider {
  readonly info: ARProviderInfo;
  initialize(mode: 'VIDEO' | 'IMAGE', maxFaces?: number): Promise<void>;
  setMode(mode: 'VIDEO' | 'IMAGE'): Promise<void>;
  detectForVideo(video: HTMLVideoElement, timestampMs: number): TrackedFace[];
  detectForImage(image: HTMLImageElement | HTMLCanvasElement): TrackedFace[];
  getDiagnostics?(): ARTrackingDiagnostics;
  resetSmoothing(): void;
  dispose(): void;
}
