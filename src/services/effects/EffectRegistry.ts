import { UNIFIED_EFFECT_CATALOG } from './EffectCatalog';
import type { UnifiedEffectCategoryId, UnifiedEffectItem } from './EffectTypes';

const FAVORITES_KEY = 'vibeverse.effects.favorites.v1';
const RECENTS_KEY = 'vibeverse.effects.recents.v1';
const MAX_RECENTS = 20;

const CATALOG_MAP = new Map<string, UnifiedEffectItem>(
  UNIFIED_EFFECT_CATALOG.map((item) => [item.id, item])
);

function safeReadArray(key: string): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function safeWriteArray(key: string, values: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getUnifiedEffectById(id: string | null | undefined): UnifiedEffectItem {
  if (!id) return UNIFIED_EFFECT_CATALOG[0];
  return CATALOG_MAP.get(id) || UNIFIED_EFFECT_CATALOG[0];
}

export function resolveActiveUnifiedEffectId(params: {
  activeFilterId: string;
  activeLensId: string;
  activeEffectId: string;
}): string {
  if (params.activeLensId && params.activeLensId !== 'ar-none') {
    const id = `lens:${params.activeLensId}`;
    if (CATALOG_MAP.has(id)) return id;
  }
  if (params.activeEffectId && params.activeEffectId !== 'effect-none') {
    const id = `fx:${params.activeEffectId}`;
    if (CATALOG_MAP.has(id)) return id;
  }
  if (params.activeFilterId && params.activeFilterId !== 'original') {
    const id = `filter:${params.activeFilterId}`;
    if (CATALOG_MAP.has(id)) return id;
  }
  return 'none';
}

export function loadFavoriteEffectIds(): string[] {
  return safeReadArray(FAVORITES_KEY).filter((id) => CATALOG_MAP.has(id));
}

export function toggleFavoriteEffectId(effectId: string): string[] {
  if (!CATALOG_MAP.has(effectId) || effectId === 'none') return loadFavoriteEffectIds();
  const current = loadFavoriteEffectIds();
  const next = current.includes(effectId)
    ? current.filter((id) => id !== effectId)
    : [effectId, ...current];
  safeWriteArray(FAVORITES_KEY, next);
  return next;
}

export function loadRecentEffectIds(): string[] {
  return safeReadArray(RECENTS_KEY).filter((id) => CATALOG_MAP.has(id) && id !== 'none');
}

export function recordRecentEffectId(effectId: string): string[] {
  if (!CATALOG_MAP.has(effectId) || effectId === 'none') return loadRecentEffectIds();
  const current = loadRecentEffectIds().filter((id) => id !== effectId);
  const next = [effectId, ...current].slice(0, MAX_RECENTS);
  safeWriteArray(RECENTS_KEY, next);
  return next;
}

export function filterUnifiedEffects(options: {
  category: UnifiedEffectCategoryId;
  query?: string;
  favoriteIds?: string[];
  recentIds?: string[];
  items?: UnifiedEffectItem[];
}): UnifiedEffectItem[] {
  const source = options.items || UNIFIED_EFFECT_CATALOG;
  const favSet = new Set(options.favoriteIds || loadFavoriteEffectIds());
  const recList = options.recentIds || loadRecentEffectIds();
  const q = (options.query || '').trim().toLowerCase();

  let filtered: UnifiedEffectItem[];
  if (options.category === 'favorites') {
    filtered = source.filter((item) => favSet.has(item.id));
  } else if (options.category === 'recent') {
    filtered = recList
      .map((id) => CATALOG_MAP.get(id))
      .filter((item): item is UnifiedEffectItem => Boolean(item));
  } else if (options.category === 'all') {
    filtered = source;
  } else {
    filtered = source.filter((item) => item.categories.includes(options.category));
  }

  if (!q) return filtered;
  return filtered.filter(
    (item) =>
      item.name.toLowerCase().includes(q) ||
      item.shortLabel.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.categories.some((c) => c.toLowerCase().includes(q))
  );
}
