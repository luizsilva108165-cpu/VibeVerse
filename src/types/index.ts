export type NavSection =
  | 'camera'
  | 'styles'
  | 'beauty'
  | 'effects'
  | 'studio'
  | 'gallery'
  | 'settings';

export type AspectRatioKey = '4:3' | '3:4' | '1:1' | '16:9' | '9:16';

export type CameraMode =
  | 'photo'
  | 'portrait'
  | 'food'
  | 'video'
  | 'timelapse'
  | 'slowmo'
  | 'night';

export type PortraitBlurLevel = 'subtle' | 'medium' | 'strong';
export type TimelapseIntervalSec = 0.5 | 1 | 2 | 5 | 10;
export type SlowMoSpeed = 1 | 0.75 | 0.5 | 0.25;

export interface CaptureModeMeta {
  id: CameraMode;
  name: string;
  shortLabel: string;
  supportedMedia: 'photo' | 'video';
  description: string;
  requiredCapabilities: string[];
  allowsARLenses: boolean;
  allowsOpticalEffects: boolean;
  allowsSimulatedCameras: boolean;
  defaultFilterId?: string;
}

export type FlashMode = 'off' | 'on' | 'auto';

export type TimerSeconds = 0 | 3 | 5 | 10;

export type StyleCollectionId =
  | 'analog-vintage'
  | 'y2k-digital'
  | 'kawaii-dreamy'
  | 'grunge-emo'
  | 'cinema-editorial'
  | 'beauty-makeup'
  | 'creative-lenses'
  | 'art-ai';

export type EffectCategoryId =
  | 'light-effects'
  | 'distortions'
  | 'animated'
  | 'face-effects'
  | 'masks'
  | 'ar'
  | '3d';

export type CameraSimulationId =
  | 'standard'
  | 'film-35mm'
  | 'disposable'
  | 'instant'
  | 'digital-2000'
  | 'super-8'
  | 'retro-compact'
  | 'cinema';

export interface CameraProcessingProfile {
  exposure: number;    // -50 to +50
  contrast: number;    // -50 to +50
  saturation: number;  // -100 to +100
  temperature: number; // -50 to +50
  fade: number;        // 0 to 50
  grain: number;       // 0 to 100
  vignette: number;    // 0 to 100
  sharpness: number;   // 0 to 100
  bloom: number;       // 0 to 100
  chromatic: number;   // 0 to 100
  lightLeak: 'none' | 'warm-edge' | 'silver-haze' | 'sunset-streak' | 'cool-prism';
}

export interface CameraSimulation {
  id: CameraSimulationId;
  name: string;
  subtitle: string;
  shortLabel: string;
  hudTag: string;
  description: string;
  deviceImage: string;
  sampleImage: string;
  previewImage: string;
  defaultFilterId: string;
  defaultAspectRatio: AspectRatioKey;
  suggestDateStamp: boolean;
  suggestBorder?: boolean;
  isDefault?: boolean;
  shutterProfile: 'digital' | 'mechanical' | 'instant' | 'cinema';
  viewfinderStyle: 'clean' | 'frame-lines' | 'corner-marks' | 'scope-guides';
  defaultLightLeak: 'none' | 'warm-edge' | 'silver-haze' | 'sunset-streak' | 'cool-prism';
  grainDefault: number;
  vignetteDefault: number;
  exposureOffset: number;
  processingProfile: CameraProcessingProfile;
  supportedModes: CameraMode[];
  tier: 'included' | 'premium';
  timestampFormat?: 'YY MM DD' | 'MMM DD YYYY' | 'DD.MM.YY';
  counterLabel?: string;
  flashBehavior: 'off' | 'warm' | 'direct' | 'soft';
  configurableControls: Array<'flash' | 'date' | 'grain' | 'leak' | 'vignette' | 'exposure' | 'sound' | 'border'>;
}

export type VibePackCategoryId =
  | 'all'
  | 'vintage'
  | 'y2k'
  | 'beauty'
  | 'cinema'
  | 'kawaii'
  | 'grunge'
  | 'food'
  | 'seasonal';

export interface VibePack {
  id: string;
  name: string;
  categoryId: Exclude<VibePackCategoryId, 'all'>;
  description: string;
  coverImage: string;
  previewImages: string[];
  includedCameras: CameraSimulationId[];
  includedFilters: string[];
  includedEffects: string[];
  defaultCameraId: CameraSimulationId;
  defaultFilterId: string;
  defaultEffectId: string;
  recommendedMode: CameraMode;
  suggestDateStamp?: boolean;
  suggestBorder?: boolean;
  entitlement: 'free' | 'premium';
  highlights: string[];
}

export interface FilterParameters {
  exposure: number;     // -50 to +50
  brightness: number;   // -50 to +50
  contrast: number;     // -50 to +50
  saturation: number;   // -100 to +100
  temperature: number;  // -50 (cool) to +50 (warm)
  tint: number;         // -50 (green) to +50 (magenta)
  highlights: number;   // -50 to +50
  shadows: number;      // -50 to +50
  sepia: number;        // 0 to 100
  hueRotate: number;    // -180 to 180
  fade: number;         // 0 to 50 (matte shadow lift)
  grain: number;        // 0 to 100
  vignette: number;     // 0 to 100
  sharpness: number;    // 0 to 100
  bloom: number;        // 0 to 100 (soft glow/halation)
  lightLeak?: 'none' | 'warm-edge' | 'silver-haze' | 'sunset-streak' | 'cool-prism';
  chromatic?: number;   // 0 to 100
}

export interface FilterPreset {
  id: string;
  name: string;
  collectionId: StyleCollectionId;
  mood: string;
  description: string;
  previewImage: string;
  params: FilterParameters;
  defaultIntensity?: number; // 0 to 100
  isQuickPreset?: boolean;
  recommendedDateStamp?: boolean;
  cameraProfileLabel?: string;
  compatibility?: Array<'camera' | 'photo' | 'video' | 'studio'>;
  status?: 'live' | 'prepared';
  preparedReason?: string;
}

export interface StyleCollection {
  id: StyleCollectionId;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  coverImage: string;
}

export type BlushStyle = 'natural' | 'apple' | 'draped' | 'sun-kissed';
export type EyeshadowStyle = 'soft' | 'smoky' | 'cut-crease' | 'halo';
export type EyelinerStyle = 'thin' | 'classic' | 'winged' | 'cat-eye';
export type BrowStyle = 'natural' | 'arched' | 'feathered';
export type LipFinish = 'satin' | 'matte' | 'gloss' | 'tint';

export interface BeautySettings {
  // Core (preserved for full backwards compatibility)
  skinSmoothing: number;   // 0 to 100
  skinEvenness: number;    // 0 to 100
  faceLighting: number;    // -30 to +50
  warmthGlow: number;      // 0 to 100
  blushIntensity: number;  // 0 to 100
  blushColor: string;
  lipIntensity: number;    // 0 to 100
  lipColor: string;
  eyeMakeup: number;       // 0 to 100
  eyeColor: string;
  eyelashes: number;       // 0 to 100
  eyebrows: number;        // 0 to 100
  presetId: string;

  // Retouch
  textureRefinement?: number;     // 0 to 100
  blemishReduction?: number;      // 0 to 100
  acneReduction?: number;         // 0 to 100
  rednessReduction?: number;      // 0 to 100
  darkCircleCorrection?: number;  // 0 to 100
  shineControl?: number;          // 0 to 100

  // Face (subtle identity-preserving adjustments)
  faceContour?: number;           // 0 to 100
  cheekDefinition?: number;       // 0 to 100
  jawlineSlim?: number;           // 0 to 100
  noseRefine?: number;            // 0 to 100
  eyeEnlarge?: number;            // 0 to 100
  lipFullness?: number;           // 0 to 100

  // Makeup — Face
  foundationIntensity?: number;   // 0 to 100
  foundationColor?: string;
  bronzerIntensity?: number;      // 0 to 100
  bronzerColor?: string;
  contourIntensity?: number;      // 0 to 100
  highlighterIntensity?: number;  // 0 to 100
  blushStyle?: BlushStyle;

  // Makeup — Eyes & Brows
  eyeshadowStyle?: EyeshadowStyle;
  eyelinerIntensity?: number;     // 0 to 100
  eyelinerColor?: string;
  eyelinerStyle?: EyelinerStyle;
  mascaraIntensity?: number;      // 0 to 100
  browColor?: string;
  browStyle?: BrowStyle;

  // Makeup — Lips
  lipFinish?: LipFinish;
  lipGloss?: number;              // 0 to 100

  // Eyes
  eyeBrightening?: number;        // 0 to 100
  irisEnhance?: number;           // 0 to 100
  irisColor?: string;
  underEyeBrighten?: number;      // 0 to 100

  // Skin
  skinToneAdjust?: number;        // -50 (cool) to +50 (warm)
  skinBrightness?: number;        // -30 to +50
  skinGlow?: number;              // 0 to 100
  skinMatte?: number;             // 0 to 100

  // Hair (crown-anchored preview; honest UI notice)
  hairColorIntensity?: number;    // 0 to 100
  hairColor?: string;
  hairShine?: number;             // 0 to 100
  hairTone?: number;              // -50 to +50

  // Body (subtle proportional balance for framing)
  bodyRefine?: number;            // 0 to 100
  shoulderBalance?: number;       // -50 to +50
  waistSubtle?: number;           // 0 to 100

  // Integrated Beauty Filter & Effect
  beautyFilterId?: string;
  beautyFilterIntensity?: number; // 0 to 100
  beautyEffectId?: string;
  beautyEffectIntensity?: number; // 0 to 100
}

export interface BeautyPreset {
  id: string;
  name: string;
  note: string;
  category?: 'natural' | 'glam' | 'korean' | 'editorial' | 'custom';
  settings: Omit<BeautySettings, 'presetId'>;
}

export type EffectRenderKind =
  | 'none'
  | 'warm-leak'
  | 'silver-flare'
  | 'prism-refract'
  | 'soft-bloom'
  | 'film-dust'
  | 'vignette-tunnel'
  | 'chromatic-shift'
  | 'mirror-split'
  | 'soft-fisheye'
  | 'shimmer-drift'
  | 'vhs-tape'
  | 'rgb-split'
  | 'glitch-shift'
  | 'motion-trails'
  | 'scan-lines'
  | 'neon-glow'
  // Phase 63844: Advanced particle, ray & atmospheric FX
  | 'floating-golden-particles'
  | 'realistic-snowfall'
  | 'firefly-aura'
  | 'floating-crystal-particles'
  | 'neon-face-aura'
  | 'celestial-light-rays'
  | 'holographic-particles'
  | 'floating-rose-petals'
  | 'butterfly-particle-trail'
  | 'sparkling-diamond-aura'
  | 'rainbow-light-reflections'
  | 'cosmic-stardust';

export interface EffectItem {
  id: string;
  name: string;
  categoryId: EffectCategoryId;
  description: string;
  previewImage: string;
  status: 'live' | 'prepared';
  renderKind: EffectRenderKind;
  requiresFaceTracking?: boolean;
  defaultIntensity: number;
}

export interface EffectCategory {
  id: EffectCategoryId;
  name: string;
  shortName: string;
  description: string;
  engineStatus: 'live' | 'hybrid' | 'prepared';
}

export interface TextOverlayItem {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  fontSize: number;
  fontStyle: 'display' | 'mono' | 'editorial';
  rotation?: number;
  align?: 'left' | 'center' | 'right';
  opacity?: number;
  zIndex?: number;
  isCaption?: boolean;
}

export interface StickerOverlayItem {
  id: string;
  kind:
    | 'date-stamp'
    | 'film-mark'
    | 'frame-corner'
    | 'heart-line'
    | 'star-mark'
    | 'moon-mark'
    | 'emoji'
    | 'caption-tag';
  label: string;
  x: number;
  y: number;
  color: string;
  scale: number;
  rotation?: number;
  opacity?: number;
  zIndex?: number;
}

export type StudioFrameStyle =
  | 'none'
  | 'thin-silver'
  | 'film-35'
  | 'editorial-white'
  | 'matte-black';

export interface NormalizedCropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0.1..1
  h: number; // 0.1..1
}

export interface StudioAdjustments {
  brightness: number;   // -50..50
  contrast: number;     // -50..50
  saturation: number;   // -100..100
  exposure: number;     // -50..50
  temperature: number;  // -50..50
  tint: number;         // -50..50
  highlights: number;   // -50..50
  shadows: number;      // -50..50
  sharpness: number;    // 0..100
  clarity: number;      // -50..100
  fade: number;         // 0..50
  grain: number;        // 0..100
  vignette: number;     // 0..100
}

export interface StudioEditState {
  filterId: string;
  filterIntensity: number;
  effectId: string;
  effectIntensity: number;
  lensId?: string;
  lensIntensity?: number;
  beauty?: BeautySettings;
  adjustments: StudioAdjustments;
  cropAspect: 'original' | 'free' | AspectRatioKey;
  freeCrop?: NormalizedCropRect | null;
  rotation: 0 | 90 | 180 | 270;
  flipHorizontal: boolean;
  flipVertical?: boolean;
  textOverlays: TextOverlayItem[];
  stickers: StickerOverlayItem[];
  frameStyle?: StudioFrameStyle;
  dateStampEnabled: boolean;
  videoTrimStart?: number;
  videoTrimEnd?: number;
  videoVolume?: number; // 0..1
  videoMuted?: boolean;
  exportFormat?: 'image/jpeg' | 'image/png' | 'image/webp';
  exportQuality?: number;
}

export interface MediaItem {
  id: string;
  type: 'photo' | 'video';
  title: string;
  blob?: Blob;
  dataUrl?: string;
  thumbnailDataUrl?: string;
  sourceMediaId?: string;
  mimeType: string;
  width: number;
  height: number;
  duration?: number;
  createdAt: number;
  updatedAt?: number;
  favorite: boolean;
  edited: boolean;
  isProject?: boolean;
  isDraft?: boolean;
  filterId?: string;
  effectId?: string;
  lensId?: string;
  simulationId?: CameraSimulationId;
  source: 'camera' | 'import' | 'studio';
  editState?: StudioEditState;
}

export type PerformanceMode = 'auto' | 'balanced' | 'performance' | 'quality';

export type CameraTopControlId =
  | 'flash'
  | 'timer'
  | 'exposure'
  | 'aspect'
  | 'quality'
  | 'ar'
  | 'effects'
  | 'grid';

export interface AppSettings {
  defaultAspectRatio: AspectRatioKey;
  showGrid: boolean;
  mirrorFrontCamera: boolean;
  dateStampEnabled: boolean;
  dateStampFormat: 'YY MM DD' | 'MMM DD YYYY' | 'DD.MM.YY';
  includeBorderInExport: boolean;
  shutterFlashEffect: boolean;
  shutterSoundEnabled: boolean;
  includeAudioInVideo: boolean;
  exportFormat: 'image/jpeg' | 'image/png' | 'image/webp';
  exportQuality: number;
  videoResolution: '720p' | '1080p';
  defaultTimer: TimerSeconds;
  autoSaveCaptures: boolean;
  screenFlashMode?: FlashMode;
  // Prompt 03.3 — Smart multi-camera & professional video preferences
  preferredRearCameraId?: string | null;
  preferredFrontCameraId?: string | null;
  photoResolutionTier?: 'standard' | 'high' | 'max';
  videoQualityPreset?: 'auto' | 'hd' | 'fhd' | 'qhd' | 'uhd' | 'dci4k' | '8k';
  videoFrameRate?: 30 | 60 | 120;
  videoAutoQuality?: boolean;
  // Persisted active simulated camera profile
  activeSimulationId?: CameraSimulationId;
  // Optional global decorative frosted blur toggle (default: true; never affects live camera background)
  frostedBlurEnabled?: boolean;
  // Adaptive performance manager preference
  performanceMode?: PerformanceMode;
  // iOS 27 camera top control bar customization
  topBarControls?: CameraTopControlId[];
  showLevelIndicator?: boolean;
  // Hardware-aware Camera Control (physical Android volume buttons)
  volumeZoomEnabled?: boolean;
  cameraControlCapsuleEnabled?: boolean;
  cameraControlSide?: 'auto' | 'right' | 'left';
  cameraControlPositionPct?: number; // 15..82
  // Native camera sound effects volume (0..100)
  cameraSoundVolume?: number;
}

export interface PendingStudioLoad {
  mediaId?: string;
  srcUrl?: string;
  mediaType: 'photo' | 'video';
  title?: string;
  filterId?: string;
  effectId?: string;
  lensId?: string;
  editState?: StudioEditState;
}
