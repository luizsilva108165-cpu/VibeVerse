import type { FilterParameters, FilterPreset } from '../types';
import { EDITORIAL_ASSETS } from '../data/assets';

const STORAGE_KEY = 'vibeverse_custom_presets_v1';

export interface CustomFilterPresetRecord {
  id: string;
  name: string;
  createdAt: number;
  params: FilterParameters;
}

export function loadCustomPresets(): FilterPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomFilterPresetRecord[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.params)
      .map((item) => ({
        id: item.id,
        name: item.name,
        collectionId: 'cinema-editorial',
        mood: 'Personalizado',
        description: 'Preset fotográfico salvo localmente no Estúdio.',
        previewImage: EDITORIAL_ASSETS.analogGolden,
        params: item.params,
        defaultIntensity: 100,
        compatibility: ['camera', 'photo', 'video', 'studio'],
        status: 'live',
      }));
  } catch {
    return [];
  }
}

export function saveCustomPreset(name: string, params: FilterParameters): FilterPreset {
  const safeName = name.trim().slice(0, 28) || 'Meu Preset';
  const id = `custom_${Date.now()}`;
  const record: CustomFilterPresetRecord = {
    id,
    name: safeName,
    createdAt: Date.now(),
    params,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const existing = raw ? (JSON.parse(raw) as CustomFilterPresetRecord[]) : [];
    const next = [record, ...(Array.isArray(existing) ? existing : [])].slice(0, 24);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }

  return {
    id,
    name: safeName,
    collectionId: 'cinema-editorial',
    mood: 'Personalizado',
    description: 'Preset fotográfico salvo localmente no Estúdio.',
    previewImage: EDITORIAL_ASSETS.analogGolden,
    params,
    defaultIntensity: 100,
    compatibility: ['camera', 'photo', 'video', 'studio'],
    status: 'live',
  };
}

export function deleteCustomPreset(id: string): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const existing = JSON.parse(raw) as CustomFilterPresetRecord[];
    if (!Array.isArray(existing)) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(existing.filter((item) => item.id !== id))
    );
  } catch {
    // Ignore storage errors
  }
}
