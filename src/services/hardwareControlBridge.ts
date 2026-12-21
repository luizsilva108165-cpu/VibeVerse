import {
  hasHarmonyNativeBridge,
  queryHarmonyHardwareLayoutInfo,
  setHarmonyCameraControlActive,
} from './platform/harmonyosBridge';

export interface VolumeKeyEvent {
  key: 'up' | 'down' | 'any';
  action: 'down' | 'up' | 'cancel';
  repeatCount: number;
}

export interface HardwareLayoutInfo {
  platform: 'android' | 'ios' | 'harmonyos' | 'web';
  manufacturer: string;
  brand: string;
  model: string;
  sdkInt: number;
  orientation: 'portrait' | 'landscape';
  screenWidthPx: number;
  screenHeightPx: number;
  hasDisplayCutout: boolean;
  exactButtonCoordsAvailable: false;
  ringerMode: 'normal' | 'vibrate' | 'silent' | 'unknown';
  suggestedSide: 'right' | 'left';
  suggestedPositionPct: number;
}

interface NativePluginHandle {
  remove?: () => Promise<void> | void;
}

interface VibeVerseDeviceBridge {
  setCameraControlActive?: (args: { enabled: boolean }) => Promise<{ active: boolean }>;
  getHardwareLayoutInfo?: () => Promise<{
    manufacturer?: string;
    brand?: string;
    model?: string;
    sdkInt?: number;
    orientation?: string;
    screenWidthPx?: number;
    screenHeightPx?: number;
    hasDisplayCutout?: boolean;
    ringerMode?: string;
  }>;
  addListener?: (
    eventName: 'volumeKeyEvent',
    listener: (ev: VolumeKeyEvent) => void
  ) => Promise<NativePluginHandle> | NativePluginHandle;
}

function getBridge(): VibeVerseDeviceBridge | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { VibeVerseDevice?: VibeVerseDeviceBridge } };
  }).Capacitor;
  return cap?.Plugins?.VibeVerseDevice ?? null;
}

export function isNativeVolumeControlSupported(): boolean {
  const bridge = getBridge();
  return Boolean(bridge && typeof bridge.setCameraControlActive === 'function');
}

export async function setNativeVolumeZoomActive(enabled: boolean): Promise<boolean> {
  if (hasHarmonyNativeBridge()) {
    const res = await setHarmonyCameraControlActive(enabled);
    return Boolean(res?.active);
  }
  const bridge = getBridge();
  if (!bridge?.setCameraControlActive) return false;
  try {
    const res = await bridge.setCameraControlActive({ enabled });
    return Boolean(res?.active);
  } catch {
    return false;
  }
}

export function subscribeVolumeKeyEvents(
  handler: (ev: VolumeKeyEvent) => void
): () => void {
  const bridge = getBridge();
  if (!bridge?.addListener) {
    return () => {};
  }

  let disposed = false;
  let handle: NativePluginHandle | null = null;

  const maybePromise = bridge.addListener('volumeKeyEvent', (ev) => {
    if (!disposed && ev && (ev.key === 'up' || ev.key === 'down' || ev.key === 'any')) {
      handler(ev);
    }
  });

  Promise.resolve(maybePromise)
    .then((resolved) => {
      if (disposed) {
        resolved?.remove?.();
      } else {
        handle = resolved;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (handle?.remove) {
      Promise.resolve(handle.remove()).catch(() => {});
    }
  };
}

/**
 * Computes an honest default lateral edge and vertical anchor percentage from
 * verified Android device info. Android does not expose exact physical millimeter
 * coordinates of volume buttons, so exactButtonCoordsAvailable is always false.
 */
function inferSuggestedPlacement(
  manufacturer: string,
  orientation: 'portrait' | 'landscape'
): { side: 'right' | 'left'; pct: number } {
  const m = manufacturer.toLowerCase();
  // Most modern Android phones place volume rockers on upper-right edge.
  // Some older Motorola/Xiaomi/Huawei models vary; user can customize anytime in Settings.
  if (orientation === 'landscape') {
    return { side: 'right', pct: 46 };
  }
  if (m.includes('samsung') || m.includes('google') || m.includes('pixel')) {
    return { side: 'right', pct: 34 };
  }
  if (m.includes('huawei') || m.includes('honor')) {
    return { side: 'right', pct: 35 };
  }
  if (m.includes('xiaomi') || m.includes('redmi') || m.includes('poco') || m.includes('motorola')) {
    return { side: 'right', pct: 36 };
  }
  return { side: 'right', pct: 38 };
}

export async function getHardwareLayoutInfo(): Promise<HardwareLayoutInfo> {
  if (hasHarmonyNativeBridge()) {
    const info = await queryHarmonyHardwareLayoutInfo();
    if (info) {
      const manufacturer = typeof info.manufacturer === 'string' ? info.manufacturer : '';
      const orientation: 'portrait' | 'landscape' =
        info.orientation === 'landscape' ? 'landscape' : 'portrait';
      const suggested = inferSuggestedPlacement(manufacturer, orientation);
      const ringer =
        info.ringerMode === 'silent' ||
        info.ringerMode === 'vibrate' ||
        info.ringerMode === 'normal'
          ? info.ringerMode
          : 'unknown';

      return {
        platform: 'harmonyos',
        manufacturer,
        brand: typeof info.brand === 'string' ? info.brand : '',
        model: typeof info.model === 'string' ? info.model : '',
        sdkInt: typeof info.sdkInt === 'number' ? info.sdkInt : 0,
        orientation,
        screenWidthPx:
          typeof info.screenWidthPx === 'number' && info.screenWidthPx > 0
            ? info.screenWidthPx
            : typeof window !== 'undefined'
              ? window.innerWidth
              : 0,
        screenHeightPx:
          typeof info.screenHeightPx === 'number' && info.screenHeightPx > 0
            ? info.screenHeightPx
            : typeof window !== 'undefined'
              ? window.innerHeight
              : 0,
        hasDisplayCutout: Boolean(info.hasDisplayCutout),
        exactButtonCoordsAvailable: false,
        ringerMode: ringer,
        suggestedSide: suggested.side,
        suggestedPositionPct: suggested.pct,
      };
    }
  }

  const bridge = getBridge();
  const isLandscape =
    typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
  const fallbackOrientation: 'portrait' | 'landscape' = isLandscape ? 'landscape' : 'portrait';

  if (bridge?.getHardwareLayoutInfo) {
    try {
      const info = await bridge.getHardwareLayoutInfo();
      const manufacturer = info.manufacturer || '';
      const orientation: 'portrait' | 'landscape' =
        info.orientation === 'landscape' ? 'landscape' : 'portrait';
      const suggested = inferSuggestedPlacement(manufacturer, orientation);
      const ringer =
        info.ringerMode === 'silent' || info.ringerMode === 'vibrate'
          ? info.ringerMode
          : 'normal';

      return {
        platform: 'android',
        manufacturer,
        brand: info.brand || '',
        model: info.model || '',
        sdkInt: typeof info.sdkInt === 'number' ? info.sdkInt : 0,
        orientation,
        screenWidthPx: info.screenWidthPx || (typeof window !== 'undefined' ? window.innerWidth : 0),
        screenHeightPx: info.screenHeightPx || (typeof window !== 'undefined' ? window.innerHeight : 0),
        hasDisplayCutout: Boolean(info.hasDisplayCutout),
        exactButtonCoordsAvailable: false,
        ringerMode: ringer,
        suggestedSide: suggested.side,
        suggestedPositionPct: suggested.pct,
      };
    } catch {
      // Fall through to honest web fallback
    }
  }

  return {
    platform: 'web',
    manufacturer: '',
    brand: '',
    model: '',
    sdkInt: 0,
    orientation: fallbackOrientation,
    screenWidthPx: typeof window !== 'undefined' ? window.innerWidth : 0,
    screenHeightPx: typeof window !== 'undefined' ? window.innerHeight : 0,
    hasDisplayCutout: false,
    exactButtonCoordsAvailable: false,
    ringerMode: 'normal',
    suggestedSide: 'right',
    suggestedPositionPct: fallbackOrientation === 'landscape' ? 46 : 38,
  };
}
