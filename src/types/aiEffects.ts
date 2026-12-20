export type AIEffectKind = 'filter' | 'ar-lens';

export type AIEffectCategory =
  | 'cinematic'
  | 'vintage'
  | 'portrait'
  | 'moody'
  | 'vibrant'
  | 'dreamy'
  | 'animals'
  | 'eyewear'
  | 'headwear'
  | 'makeup'
  | 'masks'
  | 'fantasy'
  | 'interactive';

export type AIPreviewAssetKey =
  | 'golden'
  | 'night'
  | 'pastel'
  | 'rooftop'
  | 'coast'
  | 'beauty';

export type AILightLeakKind =
  | 'none'
  | 'warm-edge'
  | 'silver-haze'
  | 'sunset-streak'
  | 'cool-prism';

export interface AIFilterConfig {
  exposure: number;           // -50..50
  brightness: number;         // -50..50
  contrast: number;           // -50..50
  saturation: number;         // -100..100
  temperature: number;        // -50..50
  tint: number;               // -50..50
  highlights: number;         // -50..50
  shadows: number;            // -50..50
  sepia: number;              // 0..100
  hueRotate: number;          // -180..180
  fade: number;               // 0..50
  grain: number;              // 0..100
  vignette: number;           // 0..100
  sharpness: number;          // 0..100
  bloom: number;              // 0..100 (glow / halation)
  chromatic: number;          // 0..100
  blur: number;               // 0..20 (global soft focus blur px)
  focusBlur: number;          // 0..100 (radial outer blur / tilt-shift)
  focusRadius: number;        // 15..85 (% sharp center radius)
  lightLeak: AILightLeakKind;
  colorGradeHex: string;      // #RRGGBB (used when colorGradeStrength > 0)
  colorGradeStrength: number; // 0..60
  shadowTintHex: string;      // #RRGGBB
  highlightTintHex: string;   // #RRGGBB
}

export type AIARLayerKind =
  | 'glasses'
  | 'sunglasses'
  | 'animal-ears'
  | 'nose'
  | 'mask'
  | 'hat'
  | 'crown'
  | 'halo'
  | 'makeup-blush'
  | 'makeup-lips'
  | 'makeup-eyeshadow'
  | 'makeup-eyeliner'
  | 'face-paint'
  | 'decoration-3d'
  | 'particles'
  | 'whiskers';

export type AIARAnchor =
  | 'eyes'
  | 'forehead'
  | 'crown'
  | 'nose'
  | 'mouth'
  | 'cheeks'
  | 'full-face'
  | 'orbit-head';

export type AIARVariant =
  | 'round'
  | 'cat-eye'
  | 'aviator'
  | 'visor'
  | 'cat'
  | 'bunny'
  | 'fox'
  | 'bear'
  | 'puppy'
  | 'mouse'
  | 'button'
  | 'snout'
  | 'beanie'
  | 'beret'
  | 'bucket'
  | 'wizard'
  | 'top-hat'
  | 'masquerade'
  | 'half-mask'
  | 'cyber-visor'
  | 'crystal'
  | 'gem'
  | 'star'
  | 'heart'
  | 'butterfly'
  | 'petal'
  | 'sparkle'
  | 'snow'
  | 'ring'
  | 'orb'
  | 'prism'
  | 'freckles'
  | 'liner-wing'
  | 'soft'
  | 'bold';

export type AIARAnimation =
  | 'none'
  | 'float'
  | 'pulse'
  | 'bounce'
  | 'orbit'
  | 'twinkle'
  | 'wiggle'
  | 'sway';

export type AIARExpressionTrigger =
  | 'always'
  | 'smile'
  | 'mouthOpen'
  | 'blink'
  | 'eyebrowsRaised'
  | 'kiss';

export type AIARWarpMode =
  | 'none'
  | 'big-eyes'
  | 'tiny-mouth'
  | 'big-head'
  | 'tiny-face'
  | 'giant-nose'
  | 'wide-face'
  | 'narrow-face'
  | 'alien-face'
  | 'inflated-cheeks';

export interface AIARLayer {
  kind: AIARLayerKind;
  variant: AIARVariant;
  anchor: AIARAnchor;
  primaryColor: string;     // #RRGGBB
  secondaryColor: string;   // #RRGGBB
  accentColor: string;      // #RRGGBB
  opacity: number;          // 0.05..1
  scale: number;            // 0.3..2.2
  offsetX: number;          // -0.5..0.5
  offsetY: number;          // -0.6..0.6
  animation: AIARAnimation;
  animationSpeed: number;   // 0.2..3
  trigger: AIARExpressionTrigger;
  particleCount: number;    // 0..24
  depth3D: number;          // 0..1
}

export interface AIARConfig {
  requiresFaceTracking: boolean;
  warpMode: AIARWarpMode;
  warpStrength: number;     // 0..100
  layers: AIARLayer[];      // max 8
}

export interface AIEffectDefinition {
  schemaVersion: 1;
  kind: AIEffectKind;
  name: string;
  description: string;
  category: AIEffectCategory;
  tags: string[];
  defaultIntensity: number; // 0..100
  previewAssetKey: AIPreviewAssetKey;
  filter: AIFilterConfig;
  ar?: AIARConfig;
}

export interface SavedAIEffectRecord {
  id: string;
  ownerUid: string;
  kind: AIEffectKind;
  name: string;
  description: string;
  category: AIEffectCategory;
  tags: string[];
  defaultIntensity: number;
  previewAssetKey: AIPreviewAssetKey;
  promptSummary: string;
  definition: AIEffectDefinition;
  publishedEffectId: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export type PublicEffectStatus = 'active' | 'flagged' | 'removed';

export interface PublicAIEffectRecord {
  id: string;
  creatorUid: string;
  creatorName: string;
  kind: AIEffectKind;
  name: string;
  description: string;
  category: AIEffectCategory;
  tags: string[];
  defaultIntensity: number;
  previewAssetKey: AIPreviewAssetKey;
  definition: AIEffectDefinition;
  status: PublicEffectStatus;
  reportCount: number;
  moderationNote?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type EffectReportReason =
  | 'hate-or-harassment'
  | 'nsfw-or-explicit'
  | 'spam-or-misleading'
  | 'copyright'
  | 'broken-effect'
  | 'other';

export interface EffectReportPayload {
  effectId: string;
  reason: EffectReportReason;
  note: string;
}

export interface AIGenerateEffectRequest {
  prompt: string;
  mode: 'auto' | AIEffectKind;
  currentDefinition?: AIEffectDefinition | null;
}

export interface AIGenerateEffectResponse {
  definition: AIEffectDefinition;
  summary: string;
  safetyNote?: string;
  moderationStatus: 'approved';
}

export const AI_EFFECT_CATEGORIES: Array<{
  id: AIEffectCategory;
  label: string;
  group: 'filter' | 'ar';
}> = [
  { id: 'cinematic', label: 'Cinematic', group: 'filter' },
  { id: 'vintage', label: 'Vintage', group: 'filter' },
  { id: 'portrait', label: 'Portrait', group: 'filter' },
  { id: 'moody', label: 'Moody', group: 'filter' },
  { id: 'vibrant', label: 'Vibrant', group: 'filter' },
  { id: 'dreamy', label: 'Dreamy', group: 'filter' },
  { id: 'animals', label: 'Animals', group: 'ar' },
  { id: 'eyewear', label: 'Eyewear', group: 'ar' },
  { id: 'headwear', label: 'Headwear', group: 'ar' },
  { id: 'makeup', label: 'Makeup', group: 'ar' },
  { id: 'masks', label: 'Masks', group: 'ar' },
  { id: 'fantasy', label: 'Fantasy', group: 'ar' },
  { id: 'interactive', label: 'Interactive', group: 'ar' },
];

export const AI_REPORT_REASONS: Array<{
  id: EffectReportReason;
  label: string;
}> = [
  { id: 'nsfw-or-explicit', label: 'NSFW or explicit content' },
  { id: 'hate-or-harassment', label: 'Hate speech or harassment' },
  { id: 'spam-or-misleading', label: 'Spam or misleading metadata' },
  { id: 'copyright', label: 'Copyright or trademark concern' },
  { id: 'broken-effect', label: 'Broken or unusable effect' },
  { id: 'other', label: 'Other safety concern' },
];
