import type {
  AIARAnchor,
  AIARAnimation,
  AIARConfig,
  AIARExpressionTrigger,
  AIARLayer,
  AIARLayerKind,
  AIARVariant,
  AIARWarpMode,
  AIEffectCategory,
  AIEffectDefinition,
  AIEffectKind,
  AIFilterConfig,
  AILightLeakKind,
  AIPreviewAssetKey,
} from '../types/aiEffects.ts';

export const ALLOWED_KINDS = new Set<AIEffectKind>(['filter', 'ar-lens']);

export const ALLOWED_CATEGORIES = new Set<AIEffectCategory>([
  'cinematic',
  'vintage',
  'portrait',
  'moody',
  'vibrant',
  'dreamy',
  'animals',
  'eyewear',
  'headwear',
  'makeup',
  'masks',
  'fantasy',
  'interactive',
]);

export const ALLOWED_PREVIEW_KEYS = new Set<AIPreviewAssetKey>([
  'golden',
  'night',
  'pastel',
  'rooftop',
  'coast',
  'beauty',
]);

export const ALLOWED_LIGHT_LEAKS = new Set<AILightLeakKind>([
  'none',
  'warm-edge',
  'silver-haze',
  'sunset-streak',
  'cool-prism',
]);

export const ALLOWED_AR_LAYER_KINDS = new Set<AIARLayerKind>([
  'glasses',
  'sunglasses',
  'animal-ears',
  'nose',
  'mask',
  'hat',
  'crown',
  'halo',
  'makeup-blush',
  'makeup-lips',
  'makeup-eyeshadow',
  'makeup-eyeliner',
  'face-paint',
  'decoration-3d',
  'particles',
  'whiskers',
]);

export const ALLOWED_AR_ANCHORS = new Set<AIARAnchor>([
  'eyes',
  'forehead',
  'crown',
  'nose',
  'mouth',
  'cheeks',
  'full-face',
  'orbit-head',
]);

export const ALLOWED_AR_VARIANTS = new Set<AIARVariant>([
  'round',
  'cat-eye',
  'aviator',
  'visor',
  'cat',
  'bunny',
  'fox',
  'bear',
  'puppy',
  'mouse',
  'button',
  'snout',
  'beanie',
  'beret',
  'bucket',
  'wizard',
  'top-hat',
  'masquerade',
  'half-mask',
  'cyber-visor',
  'crystal',
  'gem',
  'star',
  'heart',
  'butterfly',
  'petal',
  'sparkle',
  'snow',
  'ring',
  'orb',
  'prism',
  'freckles',
  'liner-wing',
  'soft',
  'bold',
]);

export const ALLOWED_AR_ANIMATIONS = new Set<AIARAnimation>([
  'none',
  'float',
  'pulse',
  'bounce',
  'orbit',
  'twinkle',
  'wiggle',
  'sway',
]);

export const ALLOWED_AR_TRIGGERS = new Set<AIARExpressionTrigger>([
  'always',
  'smile',
  'mouthOpen',
  'blink',
  'eyebrowsRaised',
  'kiss',
]);

export const ALLOWED_AR_WARPS = new Set<AIARWarpMode>([
  'none',
  'big-eyes',
  'tiny-mouth',
  'big-head',
  'tiny-face',
  'giant-nose',
  'wide-face',
  'narrow-face',
  'alien-face',
  'inflated-cheeks',
]);

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

// Deterministic baseline content safety filter (runs server-side and client-side).
// Never trusts user prompts or generated names/descriptions blindly.
const BLOCKED_TERMS = [
  'nude',
  'naked',
  'nudity',
  'porn',
  'nsfw',
  'explicit sexual',
  'gore',
  'self-harm',
  'suicide',
  'kill yourself',
  'hate speech',
  'swastika',
  'nazi',
  'terrorist',
  'blackface',
  'yellowface',
  'racial slur',
  'deepfake',
  'undress',
  'strip clothes',
  'eval(',
  'new function',
  '<script',
  'javascript:',
  'onerror=',
  'onload=',
  'data:text/html',
];

export const DEFAULT_AI_FILTER_CONFIG: AIFilterConfig = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  sepia: 0,
  hueRotate: 0,
  fade: 0,
  grain: 0,
  vignette: 0,
  sharpness: 0,
  bloom: 0,
  chromatic: 0,
  blur: 0,
  focusBlur: 0,
  focusRadius: 52,
  lightLeak: 'none',
  colorGradeHex: '#F0F1F3',
  colorGradeStrength: 0,
  shadowTintHex: '#1B1E23',
  highlightTintHex: '#F0F1F3',
};

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.max(min, Math.min(max, num));
  return Math.round(clamped * 100) / 100;
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (HEX_COLOR_RE.test(trimmed)) return trimmed.toUpperCase();
  }
  return fallback;
}

function sanitizeText(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLen) || fallback;
}

function pickEnum<T extends string>(value: unknown, allowed: Set<T>, fallback: T): T {
  if (typeof value === 'string' && allowed.has(value as T)) {
    return value as T;
  }
  return fallback;
}

export function checkContentSafety(text: string): { safe: boolean; reason?: string } {
  const normalized = (text || '').toLowerCase();
  if (!normalized.trim()) {
    return { safe: false, reason: 'Please enter a description.' };
  }
  for (const term of BLOCKED_TERMS) {
    if (normalized.includes(term)) {
      return {
        safe: false,
        reason: 'This request contains disallowed or unsafe content. Try describing a creative photographic style or AR accessory instead.',
      };
    }
  }
  return { safe: true };
}

export function containsUnsafeCodePattern(raw: unknown): boolean {
  const serialized = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
  const lower = serialized.toLowerCase();
  return (
    lower.includes('<script') ||
    lower.includes('javascript:') ||
    lower.includes('eval(') ||
    lower.includes('new function') ||
    lower.includes('__proto__') ||
    lower.includes('constructor(') ||
    lower.includes('innerhtml') ||
    lower.includes('dangerouslysetinnerhtml')
  );
}

export function sanitizeFilterConfig(input: unknown): AIFilterConfig {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const d = DEFAULT_AI_FILTER_CONFIG;
  return {
    exposure: clampNum(src.exposure, -50, 50, d.exposure),
    brightness: clampNum(src.brightness, -50, 50, d.brightness),
    contrast: clampNum(src.contrast, -50, 50, d.contrast),
    saturation: clampNum(src.saturation, -100, 100, d.saturation),
    temperature: clampNum(src.temperature, -50, 50, d.temperature),
    tint: clampNum(src.tint, -50, 50, d.tint),
    highlights: clampNum(src.highlights, -50, 50, d.highlights),
    shadows: clampNum(src.shadows, -50, 50, d.shadows),
    sepia: clampNum(src.sepia, 0, 100, d.sepia),
    hueRotate: clampNum(src.hueRotate, -180, 180, d.hueRotate),
    fade: clampNum(src.fade, 0, 50, d.fade),
    grain: clampNum(src.grain, 0, 100, d.grain),
    vignette: clampNum(src.vignette, 0, 100, d.vignette),
    sharpness: clampNum(src.sharpness, 0, 100, d.sharpness),
    bloom: clampNum(src.bloom, 0, 100, d.bloom),
    chromatic: clampNum(src.chromatic, 0, 100, d.chromatic),
    blur: clampNum(src.blur, 0, 20, d.blur),
    focusBlur: clampNum(src.focusBlur, 0, 100, d.focusBlur),
    focusRadius: clampNum(src.focusRadius, 15, 85, d.focusRadius),
    lightLeak: pickEnum(src.lightLeak, ALLOWED_LIGHT_LEAKS, 'none'),
    colorGradeHex: sanitizeHexColor(src.colorGradeHex, d.colorGradeHex),
    colorGradeStrength: clampNum(src.colorGradeStrength, 0, 60, d.colorGradeStrength),
    shadowTintHex: sanitizeHexColor(src.shadowTintHex, d.shadowTintHex),
    highlightTintHex: sanitizeHexColor(src.highlightTintHex, d.highlightTintHex),
  };
}

export function sanitizeARLayer(input: unknown): AIARLayer | null {
  if (!input || typeof input !== 'object') return null;
  const src = input as Record<string, unknown>;
  if (typeof src.kind !== 'string' || !ALLOWED_AR_LAYER_KINDS.has(src.kind as AIARLayerKind)) {
    return null;
  }
  const kind = src.kind as AIARLayerKind;
  const defaultAnchor: AIARAnchor =
    kind === 'glasses' || kind === 'sunglasses' || kind === 'makeup-eyeshadow' || kind === 'makeup-eyeliner'
      ? 'eyes'
      : kind === 'animal-ears' || kind === 'hat' || kind === 'crown' || kind === 'halo'
        ? 'crown'
        : kind === 'nose' || kind === 'whiskers'
          ? 'nose'
          : kind === 'makeup-lips'
            ? 'mouth'
            : kind === 'makeup-blush'
              ? 'cheeks'
              : kind === 'particles'
                ? 'orbit-head'
                : 'full-face';

  return {
    kind,
    variant: pickEnum(src.variant, ALLOWED_AR_VARIANTS, 'soft'),
    anchor: pickEnum(src.anchor, ALLOWED_AR_ANCHORS, defaultAnchor),
    primaryColor: sanitizeHexColor(src.primaryColor, '#E6E9EE'),
    secondaryColor: sanitizeHexColor(src.secondaryColor, '#858B94'),
    accentColor: sanitizeHexColor(src.accentColor, '#F0F1F3'),
    opacity: clampNum(src.opacity, 0.05, 1, 0.9),
    scale: clampNum(src.scale, 0.3, 2.2, 1),
    offsetX: clampNum(src.offsetX, -0.5, 0.5, 0),
    offsetY: clampNum(src.offsetY, -0.6, 0.6, 0),
    animation: pickEnum(src.animation, ALLOWED_AR_ANIMATIONS, 'none'),
    animationSpeed: clampNum(src.animationSpeed, 0.2, 3, 1),
    trigger: pickEnum(src.trigger, ALLOWED_AR_TRIGGERS, 'always'),
    particleCount: Math.round(clampNum(src.particleCount, 0, 24, kind === 'particles' ? 10 : 0)),
    depth3D: clampNum(src.depth3D, 0, 1, 0.5),
  };
}

export function sanitizeARConfig(input: unknown): AIARConfig {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const rawLayers = Array.isArray(src.layers) ? src.layers : [];
  const layers: AIARLayer[] = [];
  for (const item of rawLayers) {
    if (layers.length >= 8) break;
    const sanitized = sanitizeARLayer(item);
    if (sanitized) layers.push(sanitized);
  }
  return {
    requiresFaceTracking: src.requiresFaceTracking !== false,
    warpMode: pickEnum(src.warpMode, ALLOWED_AR_WARPS, 'none'),
    warpStrength: clampNum(src.warpStrength, 0, 100, 0),
    layers,
  };
}

export interface ValidateEffectResult {
  ok: true;
  definition: AIEffectDefinition;
}

export interface ValidateEffectError {
  ok: false;
  error: string;
}

export function validateAndSanitizeEffectDefinition(
  input: unknown
): ValidateEffectResult | ValidateEffectError {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Effect definition must be an object.' };
  }

  if (containsUnsafeCodePattern(input)) {
    return { ok: false, error: 'Rejected unsafe code-like content inside effect definition.' };
  }

  const src = input as Record<string, unknown>;
  const kind = pickEnum(src.kind, ALLOWED_KINDS, 'filter');
  const name = sanitizeText(src.name, 48, 'Untitled Vibe');
  const description = sanitizeText(src.description, 240, 'Custom AI-crafted visual effect.');

  if (name.length < 2) {
    return { ok: false, error: 'Effect name must be at least 2 characters.' };
  }

  const safetyCheck = checkContentSafety(`${name} ${description}`);
  if (!safetyCheck.safe) {
    return { ok: false, error: safetyCheck.reason || 'Effect failed safety checks.' };
  }

  const rawTags = Array.isArray(src.tags) ? src.tags : [];
  const tags: string[] = [];
  for (const t of rawTags) {
    if (tags.length >= 6) break;
    const cleaned = sanitizeText(t, 20, '').toLowerCase();
    if (cleaned.length >= 2 && !tags.includes(cleaned) && checkContentSafety(cleaned).safe) {
      tags.push(cleaned);
    }
  }

  const filter = sanitizeFilterConfig(src.filter);
  const ar = kind === 'ar-lens' ? sanitizeARConfig(src.ar) : undefined;

  if (kind === 'ar-lens' && (!ar || ar.layers.length === 0)) {
    return {
      ok: false,
      error: 'AR lens must include at least one valid parametric layer.',
    };
  }

  const defaultCategory: AIEffectCategory = kind === 'ar-lens' ? 'interactive' : 'cinematic';
  const defaultPreview: AIPreviewAssetKey = kind === 'ar-lens' ? 'beauty' : 'golden';

  return {
    ok: true,
    definition: {
      schemaVersion: 1,
      kind,
      name,
      description,
      category: pickEnum(src.category, ALLOWED_CATEGORIES, defaultCategory),
      tags,
      defaultIntensity: clampNum(src.defaultIntensity, 0, 100, 85),
      previewAssetKey: pickEnum(src.previewAssetKey, ALLOWED_PREVIEW_KEYS, defaultPreview),
      filter,
      ...(ar ? { ar } : {}),
    },
  };
}

export function isValidFirestoreDocId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function createSafeEffectId(prefix: string = 'fx'): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
