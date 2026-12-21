import { Capacitor } from '@capacitor/core';
import {
  detectHarmonyOSRuntime,
  hasHarmonyNativeBridge,
  queryHarmonyDeviceCapabilities,
  queryHarmonyHardwareLayoutInfo,
  triggerHarmonyHaptic,
  type HarmonyOSRuntimeInfo,
} from './harmonyosBridge';

export type VibeVersePlatform = 'android' | 'ios' | 'harmonyos' | 'web';

export type PlatformThermalState =
  | 'nominal'
  | 'light'
  | 'moderate'
  | 'severe'
  | 'critical'
  | 'unknown';

export type PlatformRingerMode = 'normal' | 'vibrate' | 'silent' | 'unknown';

export type HapticStyle = 'light' | 'medium' | 'heavy' | 'selection' | 'success';

export interface SafeAreaMetrics {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PlatformDeviceCapabilities {
  platform: VibeVersePlatform;
  isNativeApp: boolean;
  manufacturer: string;
  brand: string;
  model: string;
  osVersion: string;
  cpuCores: number;
  totalMemoryMb: number | null;
  availableMemoryMb: number | null;
  lowMemory: boolean;
  thermalState: PlatformThermalState;
  hasDepthSensor: boolean;
  depthSensorKind: 'tof' | 'lidar' | 'truedepth' | 'none' | 'unknown';
  hardwareAvcEncoder: boolean;
  hardwareHevcEncoder: boolean;
  encoderNames: string[];
  jsHeapUsedMb: number | null;
  ringerMode: PlatformRingerMode;
  ringerDetectionSupported: boolean;
  supportsVolumeButtonZoom: boolean;
  supportsNativeHaptics: boolean;
  supportsNativeCameraSession: boolean;
  supportsMediaLibrarySave: boolean;
  cameraAvailable: boolean;
  orientation: 'portrait' | 'landscape';
  screenWidth: number;
  screenHeight: number;
  pixelRatio: number;
  safeArea: SafeAreaMetrics;
  hasDisplayCutout: boolean;
  exactButtonCoordsAvailable: false;
  harmonyos?: HarmonyOSRuntimeInfo;
}

interface NativeVibeVerseDevicePlugin {
  getDeviceCapabilities?: () => Promise<Record<string, unknown>>;
  getHardwareLayoutInfo?: () => Promise<Record<string, unknown>>;
  getRingerMode?: () => Promise<{ ringerMode?: string; supported?: boolean }>;
  triggerHaptic?: (options: { style: HapticStyle }) => Promise<{ triggered?: boolean }>;
}

function getNativeDevicePlugin(): NativeVibeVerseDevicePlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { VibeVerseDevice?: NativeVibeVerseDevicePlugin } };
  }).Capacitor;
  return cap?.Plugins?.VibeVerseDevice ?? null;
}

export function getPlatform(): VibeVersePlatform {
  const harmony = detectHarmonyOSRuntime();
  if (harmony.isHarmonyOS) return 'harmonyos';
  const detected = Capacitor.getPlatform();
  if (detected === 'android') return 'android';
  if (detected === 'ios') return 'ios';
  return 'web';
}

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform() || hasHarmonyNativeBridge();
}

/**
 * Resolves the backend API base URL cleanly for web vs. future packaged mobile apps.
 * - On Web (dev/prod same-origin server): returns relative path as-is.
 * - On Native (Android/iOS): uses `VITE_API_BASE_URL` when explicitly configured via HTTPS.
 *   Never hardcodes a production URL or exposes any server-side secret.
 */
export function resolveApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!isNativePlatform()) {
    return normalizedPath;
  }
  const configured =
    typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim()
      : undefined;
  if (!configured) {
    return normalizedPath;
  }
  return `${configured.replace(/\/+$/, '')}${normalizedPath}`;
}

function readJsHeapUsedMb(): number | null {
  if (typeof performance === 'undefined') return null;
  const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
  return Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
}

function normalizeThermalState(raw: unknown): PlatformThermalState {
  if (
    raw === 'nominal' ||
    raw === 'light' ||
    raw === 'moderate' ||
    raw === 'severe' ||
    raw === 'critical'
  ) {
    return raw;
  }
  return 'unknown';
}

function normalizeRingerMode(raw: unknown): PlatformRingerMode {
  if (raw === 'normal' || raw === 'vibrate' || raw === 'silent') {
    return raw;
  }
  return 'unknown';
}

function normalizeDepthKind(raw: unknown, hasDepth: boolean): PlatformDeviceCapabilities['depthSensorKind'] {
  if (raw === 'lidar' || raw === 'truedepth' || raw === 'tof' || raw === 'none') {
    return raw;
  }
  return hasDepth ? 'unknown' : 'none';
}

export async function triggerPlatformHaptic(style: HapticStyle = 'light'): Promise<boolean> {
  if (hasHarmonyNativeBridge()) {
    return await triggerHarmonyHaptic(style);
  }
  const plugin = getNativeDevicePlugin();
  if (plugin?.triggerHaptic) {
    try {
      const res = await plugin.triggerHaptic({ style });
      return Boolean(res?.triggered);
    } catch {
      return false;
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      const duration = style === 'heavy' ? 24 : style === 'medium' ? 16 : 10;
      return navigator.vibrate(duration);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Queries real platform & device capabilities across Android, iOS, and Web.
 * Never reports unavailable hardware capabilities as supported.
 */
export async function getPlatformCapabilities(): Promise<PlatformDeviceCapabilities> {
  const harmony = detectHarmonyOSRuntime();
  const platform = getPlatform();
  const isNative = isNativePlatform();
  const cpuCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const deviceMemoryGb =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as { deviceMemory?: number }).deviceMemory
      : undefined;
  const screenWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  const screenHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
  const pixelRatio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const orientation: 'portrait' | 'landscape' = screenWidth > screenHeight ? 'landscape' : 'portrait';
  const cameraAvailable =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  const base: PlatformDeviceCapabilities = {
    platform,
    isNativeApp: isNative,
    manufacturer: platform === 'ios' ? 'Apple' : '',
    brand: platform === 'ios' ? 'Apple' : '',
    model: '',
    osVersion: harmony.isHarmonyOS
      ? harmony.distributionOSVersion
        ? `${harmony.distributionOSName || 'HarmonyOS'} ${harmony.distributionOSVersion}`
        : harmony.osFullName
      : '',
    cpuCores,
    totalMemoryMb: typeof deviceMemoryGb === 'number' ? Math.round(deviceMemoryGb * 1024) : null,
    availableMemoryMb: null,
    lowMemory: typeof deviceMemoryGb === 'number' ? deviceMemoryGb <= 2 : false,
    thermalState: 'unknown',
    hasDepthSensor: false,
    depthSensorKind: 'none',
    hardwareAvcEncoder: false,
    hardwareHevcEncoder: false,
    encoderNames: [],
    jsHeapUsedMb: readJsHeapUsedMb(),
    ringerMode: 'unknown',
    ringerDetectionSupported: false,
    supportsVolumeButtonZoom: false,
    supportsNativeHaptics: false,
    supportsNativeCameraSession: false, // Future unified native CameraX/AVFoundation/CameraKit session plugin
    supportsMediaLibrarySave: false,    // Future native MediaStore/PHPhotoLibrary/PhotoAccessHelper plugin
    cameraAvailable,
    orientation,
    screenWidth,
    screenHeight,
    pixelRatio,
    safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
    hasDisplayCutout: false,
    exactButtonCoordsAvailable: false,
    harmonyos: harmony.isHarmonyOS ? harmony : undefined,
  };

  if (hasHarmonyNativeBridge()) {
    try {
      const [capsRaw, layoutRaw] = await Promise.all([
        queryHarmonyDeviceCapabilities(),
        queryHarmonyHardwareLayoutInfo(),
      ]);
      const caps = capsRaw || {};
      const layout = layoutRaw || {};
      const safeAreaRaw = layout.safeArea as Partial<SafeAreaMetrics> | undefined;
      const mergedHasDepth = Boolean(caps.hasDepthSensor);

      return {
        ...base,
        manufacturer: typeof layout.manufacturer === 'string' ? layout.manufacturer : typeof caps.manufacturer === 'string' ? caps.manufacturer : base.manufacturer,
        brand: typeof layout.brand === 'string' ? layout.brand : typeof caps.brand === 'string' ? caps.brand : base.brand,
        model: typeof layout.model === 'string' ? layout.model : typeof caps.model === 'string' ? caps.model : '',
        osVersion:
          typeof layout.osVersion === 'string'
            ? layout.osVersion
            : typeof caps.osVersion === 'string'
              ? caps.osVersion
              : base.osVersion,
        cpuCores:
          typeof caps.cpuCores === 'number' && caps.cpuCores > 0 ? caps.cpuCores : base.cpuCores,
        totalMemoryMb:
          typeof caps.totalMemoryMb === 'number' ? Math.round(caps.totalMemoryMb) : base.totalMemoryMb,
        availableMemoryMb:
          typeof caps.availableMemoryMb === 'number' ? Math.round(caps.availableMemoryMb) : null,
        lowMemory: Boolean(caps.lowMemory),
        thermalState: normalizeThermalState(caps.thermalStatus ?? caps.thermalState),
        hasDepthSensor: mergedHasDepth,
        depthSensorKind: normalizeDepthKind(caps.depthSensorKind, mergedHasDepth),
        hardwareAvcEncoder: Boolean(caps.hardwareAvcEncoder),
        hardwareHevcEncoder: Boolean(caps.hardwareHevcEncoder),
        encoderNames: Array.isArray(caps.encoderNames)
          ? caps.encoderNames.filter((n): n is string => typeof n === 'string').slice(0, 6)
          : [],
        ringerMode: normalizeRingerMode(layout.ringerMode),
        ringerDetectionSupported: Boolean(layout.ringerDetectionSupported),
        supportsVolumeButtonZoom: false,
        supportsNativeHaptics: true,
        orientation: layout.orientation === 'landscape' ? 'landscape' : 'portrait',
        screenWidth:
          typeof layout.screenWidthPx === 'number' && layout.screenWidthPx > 0
            ? layout.screenWidthPx
            : base.screenWidth,
        screenHeight:
          typeof layout.screenHeightPx === 'number' && layout.screenHeightPx > 0
            ? layout.screenHeightPx
            : base.screenHeight,
        safeArea: {
          top: typeof safeAreaRaw?.top === 'number' ? safeAreaRaw.top : 0,
          right: typeof safeAreaRaw?.right === 'number' ? safeAreaRaw.right : 0,
          bottom: typeof safeAreaRaw?.bottom === 'number' ? safeAreaRaw.bottom : 0,
          left: typeof safeAreaRaw?.left === 'number' ? safeAreaRaw.left : 0,
        },
        hasDisplayCutout: Boolean(layout.hasDisplayCutout),
        exactButtonCoordsAvailable: false,
        harmonyos: harmony,
      };
    } catch {
      return base;
    }
  }

  const plugin = getNativeDevicePlugin();
  if (!plugin || !isNative) {
    return base;
  }

  try {
    const [caps, layout] = await Promise.all([
      plugin.getDeviceCapabilities
        ? plugin.getDeviceCapabilities()
        : Promise.resolve<Record<string, unknown>>({}),
      plugin.getHardwareLayoutInfo
        ? plugin.getHardwareLayoutInfo()
        : Promise.resolve<Record<string, unknown>>({}),
    ]);

    const mergedHasDepth = Boolean(caps.hasDepthSensor);
    const safeAreaRaw = layout.safeArea as Partial<SafeAreaMetrics> | undefined;

    return {
      ...base,
      manufacturer: typeof layout.manufacturer === 'string' ? layout.manufacturer : base.manufacturer,
      brand: typeof layout.brand === 'string' ? layout.brand : base.brand,
      model: typeof layout.model === 'string' ? layout.model : '',
      osVersion:
        typeof layout.osVersion === 'string'
          ? layout.osVersion
          : typeof layout.sdkInt === 'number'
            ? `API ${layout.sdkInt}`
            : '',
      cpuCores:
        typeof caps.cpuCores === 'number' && caps.cpuCores > 0 ? caps.cpuCores : base.cpuCores,
      totalMemoryMb:
        typeof caps.totalMemoryMb === 'number' ? Math.round(caps.totalMemoryMb) : base.totalMemoryMb,
      availableMemoryMb:
        typeof caps.availableMemoryMb === 'number' ? Math.round(caps.availableMemoryMb) : null,
      lowMemory: Boolean(caps.lowMemory),
      thermalState: normalizeThermalState(caps.thermalStatus ?? caps.thermalState),
      hasDepthSensor: mergedHasDepth,
      depthSensorKind: normalizeDepthKind(caps.depthSensorKind, mergedHasDepth),
      hardwareAvcEncoder: Boolean(caps.hardwareAvcEncoder),
      hardwareHevcEncoder: Boolean(caps.hardwareHevcEncoder),
      encoderNames: Array.isArray(caps.encoderNames)
        ? caps.encoderNames.filter((n): n is string => typeof n === 'string').slice(0, 6)
        : [],
      ringerMode: normalizeRingerMode(layout.ringerMode),
      ringerDetectionSupported:
        typeof layout.ringerDetectionSupported === 'boolean'
          ? layout.ringerDetectionSupported
          : platform === 'android',
      // Android supports direct foreground key interception via MainActivity.dispatchKeyEvent.
      // iOS does not allow unrestricted interception of system volume buttons without AVAudioSession/iOS 17.2+ event APIs.
      supportsVolumeButtonZoom: platform === 'android',
      supportsNativeHaptics: Boolean(plugin.triggerHaptic) || platform === 'ios',
      orientation: layout.orientation === 'landscape' ? 'landscape' : 'portrait',
      screenWidth:
        typeof layout.screenWidthPx === 'number' && layout.screenWidthPx > 0
          ? layout.screenWidthPx
          : base.screenWidth,
      screenHeight:
        typeof layout.screenHeightPx === 'number' && layout.screenHeightPx > 0
          ? layout.screenHeightPx
          : base.screenHeight,
      safeArea: {
        top: typeof safeAreaRaw?.top === 'number' ? safeAreaRaw.top : 0,
        right: typeof safeAreaRaw?.right === 'number' ? safeAreaRaw.right : 0,
        bottom: typeof safeAreaRaw?.bottom === 'number' ? safeAreaRaw.bottom : 0,
        left: typeof safeAreaRaw?.left === 'number' ? safeAreaRaw.left : 0,
      },
      hasDisplayCutout: Boolean(layout.hasDisplayCutout),
      exactButtonCoordsAvailable: false,
    };
  } catch {
    return base;
  }
}
