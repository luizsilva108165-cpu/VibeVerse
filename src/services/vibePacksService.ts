import type { CameraSimulationId } from '../types';

const PACKS_KEY = 'vibeverse_active_packs_v1';
const FAV_CAMS_KEY = 'vibeverse_fav_cameras_v1';
const RECENT_EFFECTS_KEY = 'vibeverse_recent_effects_v1';

export interface RecentEffectRef {
  kind: 'filter' | 'lens' | 'effect';
  id: string;
}

export function loadActivePackIds(): string[] {
  try {
    const raw = localStorage.getItem(PACKS_KEY);
    if (!raw) return ['vintage-film-pack', 'y2k-digital-pack', 'food-cafe-pack'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return ['vintage-film-pack', 'y2k-digital-pack', 'food-cafe-pack'];
  }
}

export function saveActivePackIds(ids: string[]): void {
  try {
    localStorage.setItem(PACKS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export function loadFavoriteCameraIds(): CameraSimulationId[] {
  try {
    const raw = localStorage.getItem(FAV_CAMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CameraSimulationId[]) : [];
  } catch {
    return [];
  }
}

export function saveFavoriteCameraIds(ids: CameraSimulationId[]): void {
  try {
    localStorage.setItem(FAV_CAMS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

export function loadRecentEffects(): RecentEffectRef[] {
  try {
    const raw = localStorage.getItem(RECENT_EFFECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
}

export function pushRecentEffect(ref: RecentEffectRef): RecentEffectRef[] {
  const existing = loadRecentEffects().filter(
    (item) => !(item.kind === ref.kind && item.id === ref.id)
  );
  const next = [ref, ...existing].slice(0, 10);
  try {
    localStorage.setItem(RECENT_EFFECTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
