import { FILTER_PRESETS } from '../../data/filters';
import { AR_LENSES } from '../../data/arLenses';
import { EFFECT_ITEMS } from '../../data/effects';
import type { FilterPreset } from '../../types';
import type { ARLens } from '../../types/ar';
import type { EffectItem } from '../../types';
import type {
  UnifiedEffectCategoryId,
  UnifiedEffectCategoryMeta,
  UnifiedEffectItem,
  UnifiedEffectThumbnail,
} from './EffectTypes';

export const UNIFIED_EFFECT_CATEGORIES: UnifiedEffectCategoryMeta[] = [
  { id: 'featured', label: 'Destaques' },
  { id: 'all', label: 'Todos' },
  { id: 'realistic-ar', label: 'AR 3D Realista' },
  { id: 'glasses', label: 'Óculos' },
  { id: 'accessories', label: 'Acessórios' },
  { id: 'jewelry', label: 'Joias' },
  { id: 'fantasy', label: 'Fantasia' },
  { id: 'animals', label: 'Animais' },
  { id: 'makeup', label: 'Maquiagem' },
  { id: 'beauty', label: 'Beleza' },
  { id: 'particles', label: 'Partículas' },
  { id: 'fx', label: 'FX' },
  { id: 'video-fx', label: 'Vídeo FX' },
  { id: 'color', label: 'Cor' },
  { id: 'filters', label: 'Filtros' },
  { id: 'ar-lenses', label: 'Lentes AR' },
  { id: 'stylized', label: 'Estilizados' },
  { id: 'film', label: 'Filme' },
  { id: 'y2k', label: 'Y2K' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'kawaii', label: 'Kawaii' },
  { id: 'cinema', label: 'Cinema' },
  { id: 'grunge', label: 'Grunge' },
  { id: 'neon', label: 'Neon' },
  { id: 'favorites', label: 'Favoritos' },
  { id: 'recent', label: 'Recentes' },
];

const FEATURED_FILTER_IDS = new Set([
  'natural-warm',
  'golden-hour',
  'y2k-flash',
  'vintage-90s',
  'disposable-cam',
  'cinematic-teal',
  'neon-night',
  'kawaii-pink',
  'pastel-dream',
  'black-white',
  'vhs-filter',
]);

const FEATURED_LENS_IDS = new Set([
  'cat-face',
  'bunny-face',
  'puppy-face',
  'heart-glasses',
  'sunglasses',
  'butterfly-cheeks',
  'star-freckles',
  'rose-blush',
  'flower-crown',
  'crystal-tiara',
  'angel-halo',
  'floating-hearts',
  'cyber-visor',
  'fantasy-fairy',
]);

const FEATURED_FX_IDS = new Set([
  'vhs-tape',
  'rgb-split',
  'glitch-shift',
  'neon-glow',
  'warm-leak',
]);

function filterAccent(f: FilterPreset): UnifiedEffectThumbnail {
  const map: Record<string, [string, string]> = {
    'analog-vintage': ['#F5B06B', '#7A4C2A'],
    'y2k-digital': ['#8EC5FF', '#3A4A7C'],
    'kawaii-dreamy': ['#FFB4D0', '#9E7BB5'],
    'grunge-emo': ['#6D747E', '#202328'],
    'cinema-editorial': ['#4EA8B8', '#1C303D'],
    'beauty-makeup': ['#F4C6BA', '#8C5B53'],
    'creative-lenses': ['#A8D5E5', '#5E60CE'],
    'art-ai': ['#D8DCE3', '#495057'],
  };
  const [accentHex, secondaryHex] = map[f.collectionId] || ['#D4D8DF', '#4A4F58'];

  let glyph: UnifiedEffectThumbnail['badgeGlyph'] = 'filter';
  if (f.id.includes('film') || f.id.includes('super-8') || f.id.includes('disposable') || f.id.includes('instant')) {
    glyph = 'film';
  } else if (f.id.includes('neon')) {
    glyph = 'neon';
  } else if (f.id.includes('vhs')) {
    glyph = 'vhs';
  } else if (f.id.includes('prism') || f.id.includes('chrome')) {
    glyph = 'prism';
  } else if (f.id.includes('dream') || f.id.includes('kawaii') || f.id.includes('soft-glow')) {
    glyph = 'sparkle';
  }

  const overrides: Record<string, [string, string]> = {
    'golden-hour': ['#FFB84D', '#B85A14'],
    'kawaii-pink': ['#FF9CC6', '#C8528C'],
    'neon-night': ['#FF3CB4', '#00D9FF'],
    'cinematic-teal': ['#2EC4B6', '#16324F'],
    'cinematic-amber': ['#E89E3C', '#5C3016'],
    'winter-blue': ['#91C8FF', '#254C75'],
    'analog-green': ['#68B388', '#1E4032'],
    'summer-vivid': ['#FFD166', '#118AB2'],
    'black-white': ['#EAECEF', '#212428'],
    'soft-monochrome': ['#CED4DA', '#495057'],
    'silver-noir': ['#ADB5BD', '#111317'],
    'sepia-vintage': ['#C69C6D', '#4A311D'],
  };
  const pair = overrides[f.id] || [accentHex, secondaryHex];
  return {
    accentHex: pair[0],
    secondaryHex: pair[1],
    badgeGlyph: glyph,
  };
}

function filterCategories(f: FilterPreset): UnifiedEffectCategoryId[] {
  const cats: UnifiedEffectCategoryId[] = ['all', 'filters', 'color'];
  if (f.collectionId === 'analog-vintage') cats.push('vintage', 'film');
  if (f.collectionId === 'y2k-digital') cats.push('y2k');
  if (f.collectionId === 'kawaii-dreamy') cats.push('kawaii');
  if (f.collectionId === 'grunge-emo') cats.push('grunge');
  if (f.collectionId === 'cinema-editorial') cats.push('cinema');
  if (f.collectionId === 'beauty-makeup') cats.push('beauty');
  if (f.id.includes('neon') || f.id === 'high-contrast-pop') cats.push('neon');
  if (f.id.includes('film') || f.id.includes('super-8') || f.id.includes('disposable') || f.id.includes('instant') || f.id.includes('vhs')) {
    if (!cats.includes('film')) cats.push('film');
  }
  if (FEATURED_FILTER_IDS.has(f.id)) cats.push('featured');
  return cats;
}

function lensThumb(l: ARLens): UnifiedEffectThumbnail {
  switch (l.id) {
    case 'cat-face':
      return { accentHex: '#F3B6C6', secondaryHex: '#25262A', badgeGlyph: 'cat' };
    case 'bunny-face':
      return { accentHex: '#F6E8EE', secondaryHex: '#DF9BB0', badgeGlyph: 'bunny' };
    case 'puppy-face':
    case 'tongue-fun':
      return { accentHex: '#C99771', secondaryHex: '#5E3D26', badgeGlyph: 'puppy' };
    case 'bear-face':
      return { accentHex: '#B88D6D', secondaryHex: '#4F3422', badgeGlyph: 'bear' };
    case 'fox-face':
      return { accentHex: '#E07D42', secondaryHex: '#6E2D12', badgeGlyph: 'fox' };
    case 'heart-glasses':
      return { accentHex: '#FF8EB0', secondaryHex: '#A62D58', badgeGlyph: 'heart' };
    case 'glasses':
    case 'sunglasses':
      return { accentHex: '#CFD6DF', secondaryHex: '#181A1E', badgeGlyph: 'glasses' };
    case 'flower-crown':
      return { accentHex: '#F6CED8', secondaryHex: '#5F7462', badgeGlyph: 'sparkle' };
    case 'crystal-tiara':
    case 'royal-crown':
      return { accentHex: '#D8ECFF', secondaryHex: '#6C7C96', badgeGlyph: 'crown' };
    case 'butterflies':
    case 'butterfly-cheeks':
      return { accentHex: '#E5A8F0', secondaryHex: '#6BA7E8', badgeGlyph: 'butterfly' };
    case 'angel-halo':
      return { accentHex: '#FFF6D6', secondaryHex: '#9298A6', badgeGlyph: 'halo' };
    case 'cyber-visor':
      return { accentHex: '#00E5FF', secondaryHex: '#8A4FFF', badgeGlyph: 'visor' };
    case 'rose-blush':
      return { accentHex: '#F294A8', secondaryHex: '#B04A60', badgeGlyph: 'blush' };
    case 'lip-color':
      return { accentHex: '#D94B72', secondaryHex: '#7A1C37', badgeGlyph: 'lips' };
    case 'winged-eyeliner':
      return { accentHex: '#D8DCE3', secondaryHex: '#121316', badgeGlyph: 'liner' };
    case 'star-freckles':
    case 'magic-sparkles':
    case 'blink-stars':
      return { accentHex: '#FFE8A3', secondaryHex: '#756199', badgeGlyph: 'star' };
    case 'floating-hearts':
    case 'smile-hearts':
      return { accentHex: '#FF85B3', secondaryHex: '#B83265', badgeGlyph: 'heart' };
    case 'editorial-mask':
    case 'graphic-face-paint':
      return { accentHex: '#E4E7EC', secondaryHex: '#252830', badgeGlyph: 'mask' };
    case 'fantasy-fairy':
      return { accentHex: '#C7ECFF', secondaryHex: '#C89EFF', badgeGlyph: 'fairy' };
    default:
      return { accentHex: '#CBD5E1', secondaryHex: '#475569', badgeGlyph: 'sparkle' };
  }
}

function lensCategories(l: ARLens): UnifiedEffectCategoryId[] {
  const cats: UnifiedEffectCategoryId[] = ['all', 'ar-lenses'];
  if (l.styleMode === 'realistic-ar') cats.push('realistic-ar');
  else cats.push('stylized');
  if (l.category === 'beauty') cats.push('beauty', 'makeup');
  if (l.category === 'animals') cats.push('animals');
  if (l.category === 'fantasy') cats.push('fantasy', 'kawaii');
  if (l.category === 'jewelry') cats.push('jewelry', 'accessories');
  if (l.category === 'accessories') cats.push('accessories');
  if (
    l.id.includes('glasses') ||
    l.id.includes('acetate') ||
    l.id.includes('transparent') ||
    l.id.includes('gold-wire') ||
    l.id.includes('rimless') ||
    l.id.includes('cat-eye') ||
    l.id.includes('aviator') ||
    l.id.includes('vintage') ||
    l.id.includes('oversized') ||
    l.id.includes('visor')
  ) {
    cats.push('glasses');
  }
  if (l.id === 'heart-glasses' || l.id === 'floating-hearts') cats.push('kawaii');
  if (l.id.includes('cyber-visor')) cats.push('neon', 'y2k');
  if (l.id === 'graphic-face-paint' || l.id === 'editorial-mask') cats.push('grunge', 'cinema');
  if (FEATURED_LENS_IDS.has(l.id) || (l.recommended && l.styleMode === 'realistic-ar')) cats.push('featured');
  return Array.from(new Set(cats));
}

function fxThumb(e: EffectItem): UnifiedEffectThumbnail {
  switch (e.renderKind) {
    case 'vhs-tape':
    case 'scan-lines':
      return { accentHex: '#92F2B8', secondaryHex: '#1D3326', badgeGlyph: 'vhs' };
    case 'rgb-split':
      return { accentHex: '#00F0FF', secondaryHex: '#FF3D7F', badgeGlyph: 'rgb' };
    case 'glitch-shift':
      return { accentHex: '#FF3B9A', secondaryHex: '#00E5FF', badgeGlyph: 'glitch' };
    case 'neon-glow':
    case 'neon-face-aura':
      return { accentHex: '#FF38B8', secondaryHex: '#00E5FF', badgeGlyph: 'neon' };
    case 'mirror-split':
      return { accentHex: '#DCE3EC', secondaryHex: '#333A45', badgeGlyph: 'mirror' };
    case 'warm-leak':
    case 'floating-golden-particles':
    case 'firefly-aura':
    case 'celestial-light-rays':
      return { accentHex: '#FFD166', secondaryHex: '#8C5214', badgeGlyph: 'sparkle' };
    case 'prism-refract':
    case 'chromatic-shift':
    case 'rainbow-light-reflections':
    case 'holographic-particles':
      return { accentHex: '#AEE1FF', secondaryHex: '#C59EFF', badgeGlyph: 'prism' };
    case 'floating-rose-petals':
      return { accentHex: '#FFA8C0', secondaryHex: '#9B2242', badgeGlyph: 'heart' };
    case 'butterfly-particle-trail':
      return { accentHex: '#E5A8F0', secondaryHex: '#6BA7E8', badgeGlyph: 'butterfly' };
    case 'sparkling-diamond-aura':
    case 'floating-crystal-particles':
      return { accentHex: '#E8F7FF', secondaryHex: '#5B7083', badgeGlyph: 'star' };
    case 'realistic-snowfall':
      return { accentHex: '#E8F4FF', secondaryHex: '#4F6D8A', badgeGlyph: 'star' };
    case 'cosmic-stardust':
      return { accentHex: '#9C7CFF', secondaryHex: '#181E3C', badgeGlyph: 'moon' };
    case 'film-dust':
      return { accentHex: '#D0C6B4', secondaryHex: '#3D372E', badgeGlyph: 'film' };
    case 'vignette-tunnel':
      return { accentHex: '#7B818C', secondaryHex: '#0E1014', badgeGlyph: 'moon' };
    default:
      return { accentHex: '#E0E4EA', secondaryHex: '#4A505A', badgeGlyph: 'sparkle' };
  }
}

function fxCategories(e: EffectItem): UnifiedEffectCategoryId[] {
  const cats: UnifiedEffectCategoryId[] = ['all', 'video-fx', 'fx'];
  if (
    e.renderKind === 'floating-golden-particles' ||
    e.renderKind === 'realistic-snowfall' ||
    e.renderKind === 'firefly-aura' ||
    e.renderKind === 'floating-crystal-particles' ||
    e.renderKind === 'holographic-particles' ||
    e.renderKind === 'floating-rose-petals' ||
    e.renderKind === 'butterfly-particle-trail' ||
    e.renderKind === 'sparkling-diamond-aura' ||
    e.renderKind === 'cosmic-stardust' ||
    e.renderKind === 'film-dust'
  ) {
    cats.push('particles');
  }
  if (e.renderKind === 'vhs-tape' || e.renderKind === 'scan-lines' || e.renderKind === 'film-dust') {
    cats.push('vintage', 'film');
  }
  if (e.renderKind === 'rgb-split' || e.renderKind === 'glitch-shift') cats.push('y2k', 'grunge');
  if (e.renderKind === 'neon-glow' || e.renderKind === 'neon-face-aura') cats.push('neon');
  if (e.renderKind === 'warm-leak') cats.push('vintage', 'film');
  if (FEATURED_FX_IDS.has(e.id) || e.renderKind === 'floating-golden-particles' || e.renderKind === 'realistic-snowfall' || e.renderKind === 'cosmic-stardust') {
    cats.push('featured');
  }
  return cats;
}

export function buildUnifiedEffectCatalog(): UnifiedEffectItem[] {
  const items: UnifiedEffectItem[] = [];

  // 1. Original / No effect slot always sits cleanly at index 0
  items.push({
    id: 'none',
    sourceId: 'original',
    kind: 'none',
    name: 'Normal',
    shortLabel: 'Normal',
    description: 'Imagem natural da câmera sem filtro, lente AR ou efeito extra.',
    categories: ['featured', 'all'],
    featured: true,
    requiresFaceTracking: false,
    supportsPhoto: true,
    supportsVideo: true,
    defaultIntensity: 100,
    thumbnail: {
      accentHex: '#F0F1F3',
      secondaryHex: '#30343B',
      badgeGlyph: 'none',
    },
    status: 'live',
    fallbackNote: 'Captura direta do sensor sem sobreposição.',
  });

  // 2. All LIVE photographic filters (excluding 'original', represented by 'none')
  for (const f of FILTER_PRESETS) {
    if (f.id === 'original' || f.status !== 'live') continue;
    items.push({
      id: `filter:${f.id}`,
      sourceId: f.id,
      kind: 'filter',
      name: f.name,
      shortLabel: f.cameraProfileLabel || f.name,
      description: f.description,
      categories: filterCategories(f),
      featured: FEATURED_FILTER_IDS.has(f.id),
      requiresFaceTracking: false,
      supportsPhoto: true,
      supportsVideo: true,
      defaultIntensity: f.defaultIntensity ?? 85,
      thumbnail: filterAccent(f),
      status: 'live',
      fallbackNote: 'Renderização WebGL com fallback automático em Canvas 2D.',
    });
  }

  // 3. All LIVE AR & portrait lenses (excluding 'ar-none')
  for (const l of AR_LENSES) {
    if (l.id === 'ar-none' || l.availability !== 'live') continue;
    items.push({
      id: `lens:${l.id}`,
      sourceId: l.id,
      kind: 'lens',
      name: l.name,
      shortLabel: l.thumbnailLabel || l.name,
      description: l.description,
      categories: lensCategories(l),
      featured: FEATURED_LENS_IDS.has(l.id),
      requiresFaceTracking: l.requiresFaceTracking,
      supportsPhoto: l.compatibleMedia.includes('live-camera') || l.compatibleMedia.includes('imported-photo'),
      supportsVideo: l.compatibleMedia.includes('live-camera') || l.compatibleMedia.includes('imported-video'),
      defaultIntensity: l.defaultIntensity,
      thumbnail: lensThumb(l),
      status: 'live',
      fallbackNote: l.requiresFaceTracking
        ? 'Requer rosto visível detectado pelo MediaPipe FaceLandmarker; degrada sem falhar se ausente.'
        : 'Aplicação direta sem rastreamento facial.',
      styleMode: l.styleMode ?? 'stylized-graphic',
      threeDModelId: l.threeDModelId,
    });
  }

  // 4. All LIVE optical & video effects (excluding 'effect-none')
  for (const e of EFFECT_ITEMS) {
    if (e.id === 'effect-none' || e.status !== 'live') continue;
    items.push({
      id: `fx:${e.id}`,
      sourceId: e.id,
      kind: 'video-fx',
      name: e.name,
      shortLabel: e.name,
      description: e.description,
      categories: fxCategories(e),
      featured: FEATURED_FX_IDS.has(e.id),
      requiresFaceTracking: Boolean(e.requiresFaceTracking),
      supportsPhoto: true,
      supportsVideo: true,
      defaultIntensity: e.defaultIntensity,
      thumbnail: fxThumb(e),
      status: 'live',
      fallbackNote: 'Aplicado ao vivo no preview e gravado nos pixels de foto e vídeo.',
    });
  }

  return items;
}

export const UNIFIED_EFFECT_CATALOG: UnifiedEffectItem[] = buildUnifiedEffectCatalog();

/**
 * Curated carousel order for the Instagram-style central shutter bar:
 * Normal -> featured filters -> featured AR lenses -> featured video FX -> remaining live items.
 */
export function getCarouselOrderedEffects(): UnifiedEffectItem[] {
  const normal = UNIFIED_EFFECT_CATALOG.filter((item) => item.kind === 'none');
  const featured = UNIFIED_EFFECT_CATALOG.filter((item) => item.kind !== 'none' && item.featured);
  const rest = UNIFIED_EFFECT_CATALOG.filter((item) => item.kind !== 'none' && !item.featured);
  return [...normal, ...featured, ...rest];
}
