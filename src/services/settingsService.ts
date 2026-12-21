import type { AppSettings, CameraTopControlId } from '../types';

const SETTINGS_KEY = 'vibeverse_settings_v2';

export const DEFAULT_TOP_BAR_CONTROLS: CameraTopControlId[] = [
  'flash',
  'timer',
  'quality',
  'ar',
  'effects',
];

export const DEFAULT_SETTINGS: AppSettings = {
  defaultAspectRatio: '3:4',
  showGrid: true,
  mirrorFrontCamera: true,
  dateStampEnabled: false,
  dateStampFormat: 'DD.MM.YY',
  includeBorderInExport: false,
  shutterFlashEffect: true,
  shutterSoundEnabled: true,
  includeAudioInVideo: true,
  exportFormat: 'image/jpeg',
  exportQuality: 0.92,
  videoResolution: '1080p',
  defaultTimer: 0,
  autoSaveCaptures: true,
  screenFlashMode: 'auto',
  preferredRearCameraId: null,
  preferredFrontCameraId: null,
  photoResolutionTier: 'high',
  videoQualityPreset: 'auto',
  videoFrameRate: 30,
  videoAutoQuality: true,
  activeSimulationId: 'standard',
  frostedBlurEnabled: true,
  performanceMode: 'auto',
  topBarControls: DEFAULT_TOP_BAR_CONTROLS,
  showLevelIndicator: false,
  volumeZoomEnabled: true,
  cameraControlCapsuleEnabled: true,
  cameraControlSide: 'auto',
  cameraControlPositionPct: 36,
  cameraSoundVolume: 72,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetSettings(): AppSettings {
  saveSettings(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS };
}

export function applyFrostedBlurPreference(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.frostedBlur = enabled ? 'on' : 'off';
}

export function formatDateStamp(
  date: Date = new Date(),
  format: AppSettings['dateStampFormat'] = 'DD.MM.YY'
): string {
  const yy = String(date.getFullYear()).slice(-2);
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const months = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const mmm = months[date.getMonth()];

  if (format === 'MMM DD YYYY') return `${dd} ${mmm} ${yyyy}`;
  if (format === 'DD.MM.YY') return `${dd}.${mm}.${yy}`;
  return `'${yy} ${mm} ${dd}`;
}
