import { EDITORIAL_ASSETS } from '../data/assets';
import type { FilterPreset } from '../types';
import type {
  AIEffectDefinition,
  AIFilterConfig,
  AIPreviewAssetKey,
} from '../types/aiEffects';
import type { ARLens } from '../types/ar';

export const AI_FILTER_ID_PREFIX = 'ai-filter:';
export const AI_LENS_ID_PREFIX = 'ai-lens:';

const PREVIEW_KEY_TO_URL: Record<AIPreviewAssetKey, string> = {
  golden: EDITORIAL_ASSETS.analogGolden,
  night: EDITORIAL_ASSETS.y2kFlash,
  pastel: EDITORIAL_ASSETS.dreamyPastel,
  rooftop: EDITORIAL_ASSETS.grungeNight,
  coast: EDITORIAL_ASSETS.cinemaEditorial,
  beauty: EDITORIAL_ASSETS.beautyPortrait,
};

export function getPreviewUrlForKey(key: AIPreviewAssetKey): string {
  return PREVIEW_KEY_TO_URL[key] || EDITORIAL_ASSETS.analogGolden;
}

export const PREVIEW_ASSET_OPTIONS: Array<{ key: AIPreviewAssetKey; label: string; url: string }> = [
  { key: 'beauty', label: 'Portrait', url: EDITORIAL_ASSETS.beautyPortrait },
  { key: 'golden', label: 'Sunset', url: EDITORIAL_ASSETS.analogGolden },
  { key: 'night', label: 'Night Flash', url: EDITORIAL_ASSETS.y2kFlash },
  { key: 'pastel', label: 'Soft Light', url: EDITORIAL_ASSETS.dreamyPastel },
  { key: 'rooftop', label: 'Dusk', url: EDITORIAL_ASSETS.grungeNight },
  { key: 'coast', label: 'Blue Hour', url: EDITORIAL_ASSETS.cinemaEditorial },
];

// In-memory registry of active/applied AI effects so CameraView & Studio can resolve them seamlessly
const activeFilterRegistry = new Map<string, AIEffectDefinition>();
const activeLensRegistry = new Map<string, AIEffectDefinition>();

export function registerAIEffect(id: string, definition: AIEffectDefinition): {
  filterId: string | null;
  lensId: string | null;
} {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || 'temp';
  if (definition.kind === 'ar-lens') {
    const lensKey = `${AI_LENS_ID_PREFIX}${safeId}`;
    activeLensRegistry.set(lensKey, definition);
    // Also register paired filter grading if it has non-neutral values
    const f = definition.filter;
    const hasFilterLook =
      Math.abs(f.exposure) > 0.5 ||
      Math.abs(f.brightness) > 0.5 ||
      Math.abs(f.contrast) > 0.5 ||
      Math.abs(f.saturation) > 0.5 ||
      Math.abs(f.temperature) > 0.5 ||
      Math.abs(f.tint) > 0.5 ||
      f.grain > 1 ||
      f.vignette > 1 ||
      f.bloom > 1 ||
      f.fade > 1 ||
      f.blur > 0.1 ||
      f.focusBlur > 1 ||
      f.colorGradeStrength > 0.5 ||
      f.lightLeak !== 'none';
    if (hasFilterLook) {
      const filterKey = `${AI_FILTER_ID_PREFIX}${safeId}`;
      activeFilterRegistry.set(filterKey, definition);
      return { filterId: filterKey, lensId: lensKey };
    }
    return { filterId: null, lensId: lensKey };
  }

  const filterKey = `${AI_FILTER_ID_PREFIX}${safeId}`;
  activeFilterRegistry.set(filterKey, definition);
  return { filterId: filterKey, lensId: null };
}

export function getRegisteredAIFilterDefinition(filterId: string): AIEffectDefinition | null {
  if (!filterId.startsWith(AI_FILTER_ID_PREFIX)) return null;
  return activeFilterRegistry.get(filterId) || null;
}

export function getRegisteredAILensDefinition(lensId: string): AIEffectDefinition | null {
  if (!lensId.startsWith(AI_LENS_ID_PREFIX)) return null;
  return activeLensRegistry.get(lensId) || null;
}

export function aiFilterConfigToFilterPreset(
  id: string,
  def: AIEffectDefinition
): FilterPreset {
  const f: AIFilterConfig = def.filter;
  return {
    id,
    name: def.name,
    collectionId: 'art-ai',
    mood: def.category,
    description: def.description,
    previewImage: getPreviewUrlForKey(def.previewAssetKey),
    defaultIntensity: def.defaultIntensity,
    status: 'live',
    params: {
      exposure: f.exposure,
      brightness: f.brightness,
      contrast: f.contrast,
      saturation: f.saturation,
      temperature: f.temperature,
      tint: f.tint,
      highlights: f.highlights,
      shadows: f.shadows,
      sepia: f.sepia,
      hueRotate: f.hueRotate,
      fade: f.fade,
      grain: f.grain,
      vignette: f.vignette,
      sharpness: f.sharpness,
      bloom: f.bloom,
      lightLeak: f.lightLeak,
      chromatic: f.chromatic,
    },
  };
}

export function aiDefinitionToARLens(id: string, def: AIEffectDefinition): ARLens {
  const triggers = (def.ar?.layers || [])
    .map((l) => l.trigger)
    .filter((t) => t !== 'always')
    .map((t) => (t === 'blink' ? 'bothBlink' : t)) as ARLens['triggers'];

  return {
    id,
    name: def.name,
    description: def.description,
    category: 'interactive',
    thumbnailImage: getPreviewUrlForKey(def.previewAssetKey),
    thumbnailLabel: 'AI Lens',
    badge: 'AI',
    requiresFaceTracking: def.ar?.requiresFaceTracking !== false,
    maxFaces: 2,
    layers: [],
    warpMode: (def.ar?.warpMode || 'none') as ARLens['warpMode'],
    defaultIntensity: def.defaultIntensity,
    supportsIntensity: true,
    triggers: Array.from(new Set(triggers)),
    compatibleMedia: ['live-camera', 'imported-photo', 'imported-video'],
    availability: 'live',
  };
}
