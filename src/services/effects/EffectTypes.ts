export type UnifiedEffectKind = 'none' | 'filter' | 'lens' | 'video-fx';

export type UnifiedEffectCategoryId =
  | 'featured'
  | 'all'
  | 'filters'
  | 'ar-lenses'
  | 'beauty'
  | 'film'
  | 'y2k'
  | 'vintage'
  | 'kawaii'
  | 'cinema'
  | 'grunge'
  | 'neon'
  | 'video-fx'
  | 'realistic-ar'
  | 'stylized'
  | 'glasses'
  | 'accessories'
  | 'fantasy'
  | 'animals'
  | 'jewelry'
  | 'makeup'
  | 'fx'
  | 'particles'
  | 'color'
  | 'favorites'
  | 'recent';

export interface UnifiedEffectCategoryMeta {
  id: UnifiedEffectCategoryId;
  label: string;
}

export interface UnifiedEffectThumbnail {
  accentHex: string;
  secondaryHex: string;
  badgeGlyph:
    | 'none'
    | 'filter'
    | 'film'
    | 'sparkle'
    | 'heart'
    | 'cat'
    | 'bunny'
    | 'puppy'
    | 'bear'
    | 'fox'
    | 'glasses'
    | 'crown'
    | 'butterfly'
    | 'halo'
    | 'visor'
    | 'blush'
    | 'lips'
    | 'liner'
    | 'star'
    | 'mask'
    | 'fairy'
    | 'vhs'
    | 'rgb'
    | 'glitch'
    | 'neon'
    | 'mirror'
    | 'moon'
    | 'prism';
  /** Short 1-2 character overlay monogram when no icon glyph is ideal */
  shortCode?: string;
}

export interface UnifiedEffectItem {
  /** Global unique ID: 'none' | 'filter:<id>' | 'lens:<id>' | 'fx:<id>' */
  id: string;
  /** Source ID inside FILTER_PRESETS, AR_LENSES, or EFFECT_ITEMS */
  sourceId: string;
  kind: UnifiedEffectKind;
  name: string;
  shortLabel: string;
  description: string;
  categories: UnifiedEffectCategoryId[];
  featured: boolean;
  requiresFaceTracking: boolean;
  supportsPhoto: boolean;
  supportsVideo: boolean;
  defaultIntensity: number;
  thumbnail: UnifiedEffectThumbnail;
  status: 'live' | 'prepared' | 'external-sdk';
  /** Honest note when fallback or tracking is needed */
  fallbackNote: string;
  /** Phase 63844: distinguishes true 3D PBR accessories from stylized graphic lenses */
  styleMode?: 'realistic-ar' | 'stylized-graphic';
  /** Phase 63844: linked procedural 3D accessory geometry identifier */
  threeDModelId?: string;
}

export interface EffectPlatformCompatibility {
  androidWebView: 'supported' | 'fallback-2d' | 'limited';
  iosWkWebView: 'supported' | 'fallback-2d' | 'limited';
  harmonyArkWeb: 'supported' | 'fallback-2d' | 'limited';
  desktopWeb: 'supported' | 'fallback-2d' | 'limited';
  notes: string;
}

export interface EffectValidationEntry {
  id: string;
  sourceId: string;
  name: string;
  kind: UnifiedEffectKind;
  registryPresent: boolean;
  rendererMapped: boolean;
  pixelDeltaVerified: boolean;
  pixelDeltaScore: number;
  supportsPhoto: boolean;
  supportsVideo: boolean;
  requiresFaceTracking: boolean;
  hasLocalAssetOnly: boolean;
  compatibility: EffectPlatformCompatibility;
  /** Honest verification status per Phase 63843 */
  verificationStatus:
    | 'AUTOMATED_PASS_NOT_DEVICE_VERIFIED'
    | 'PARTIAL_REQUIRES_TRACKING'
    | 'FAILED';
  notes: string;
}

export interface EffectsValidationReport {
  generatedAt: string;
  totalCatalogEffects: number;
  liveFiltersCount: number;
  liveARLensesCount: number;
  liveVideoFxCount: number;
  passedCount: number;
  failedCount: number;
  pixelVerifiedCount: number;
  deviceVerificationNote: string;
  entries: EffectValidationEntry[];
}
