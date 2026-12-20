import type { BeautyPreset, BeautySettings } from '../types';
import { normalizeBeautySettings } from '../data/beauty';

const STORAGE_KEY = 'vibeverse_custom_beauty_presets_v1';

export function loadCustomBeautyPresets(): BeautyPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is BeautyPreset =>
          Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && item.settings)
      )
      .map((item) => {
        const normalized = normalizeBeautySettings(item.settings);
        const { presetId: _unused, ...settings } = normalized;
        void _unused;
        return {
          ...item,
          category: 'custom' as const,
          settings,
        };
      });
  } catch {
    return [];
  }
}

export function saveCustomBeautyPreset(
  name: string,
  beauty: BeautySettings
): BeautyPreset[] {
  const cleanName = name.trim().slice(0, 32) || 'Meu Look';
  const normalized = normalizeBeautySettings(beauty);
  const { presetId: _unused, ...settings } = normalized;
  void _unused;
  const nextPreset: BeautyPreset = {
    id: `beauty-custom-${Date.now()}`,
    name: cleanName,
    note: 'Personalizado',
    category: 'custom',
    settings,
  };
  const updated = [nextPreset, ...loadCustomBeautyPresets()].slice(0, 20);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}

export function deleteCustomBeautyPreset(id: string): BeautyPreset[] {
  const updated = loadCustomBeautyPresets().filter((item) => item.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors
  }
  return updated;
}
