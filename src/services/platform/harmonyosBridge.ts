/**
 * Typed TypeScript client adapter for the VibeVerse HarmonyOS ArkWeb native bridge
 * (`window.VibeVerseHarmonyBridge`) and explicit HarmonyOS generation detection.
 *
 * Explicitly distinguishes:
 * - `harmonyos-next`: Pure ArkTS Stage Model / HarmonyOS 5+ (API 12+) with ArkWeb.
 * - `harmonyos-legacy-aosp`: Dual-framework HarmonyOS 2/3/4 (AOSP-compatible WebView).
 * - `openharmony`: Standalone OpenHarmony distribution without Huawei HarmonyOS marker.
 * - `unknown`: Unable to verify generation cleanly.
 *
 * Never fabricates hardware data; unavailable values remain `null` or `'unknown'`.
 */

export type HarmonyOSGeneration =
  | 'harmonyos-next'
  | 'harmonyos-legacy-aosp'
  | 'openharmony'
  | 'unknown';

export type HarmonyBridgeHapticStyle = 'light' | 'medium' | 'heavy' | 'selection' | 'success';

export interface HarmonyOSBridgeInfo {
  platform: 'harmonyos';
  bridgeVersion: string;
  generation: HarmonyOSGeneration;
  distributionOSName: string;
  distributionOSVersion: string;
  osFullName: string;
  sdkApiVersion: number | null;
  arkWebHybrid: boolean;
  nativeCameraEngineImplemented: boolean;
  modules: string[];
}

export interface HarmonyOSRuntimeInfo {
  isHarmonyOS: boolean;
  generation: HarmonyOSGeneration;
  osFullName: string;
  distributionOSName: string;
  distributionOSVersion: string;
  sdkApiVersion: number | null;
  arkWebDetected: boolean;
  hasNativeBridge: boolean;
  isArkWebHybrid: boolean;
}

export interface HarmonyFeatureCompatibility {
  cameraInterface: string;
  photoVideoCapture: string;
  webglFilters: string;
  beautyPro: string;
  faceTrackingSegmentation: string;
  aiEffects: string;
  arEffects: string;
  mediaGallery: string;
  studioEditing: string;
  mediaImportExport: string;
  settings: string;
  nativeCameraEngine: string;
  nativeMediaSave: string;
  nativeAvCodecProbing: string;
  volumeButtonZoom: string;
  ringerModeDetection: string;
}

export interface RawHarmonyWebBridge {
  getBridgeInfo?: () => string | Record<string, unknown>;
  getDeviceCapabilities?: () => string | Record<string, unknown>;
  getHardwareLayoutInfo?: () => string | Record<string, unknown>;
  getRingerMode?: () => string | Record<string, unknown>;
  setCameraControlActive?: (enabled: boolean) => string | Record<string, unknown>;
  triggerHaptic?: (style: HarmonyBridgeHapticStyle) => string | Record<string, unknown>;
  getSupportedFeatures?: () => string | Record<string, unknown>;
}

declare global {
  interface Window {
    VibeVerseHarmonyBridge?: RawHarmonyWebBridge;
  }
}

export function getHarmonyNativeBridge(): RawHarmonyWebBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.VibeVerseHarmonyBridge;
  if (!bridge || typeof bridge !== 'object') return null;
  return bridge;
}

export function hasHarmonyNativeBridge(): boolean {
  return getHarmonyNativeBridge() !== null;
}

function parseBridgePayload(raw: string | Record<string, unknown> | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
}

function normalizeGeneration(raw: unknown): HarmonyOSGeneration {
  if (
    raw === 'harmonyos-next' ||
    raw === 'harmonyos-legacy-aosp' ||
    raw === 'openharmony'
  ) {
    return raw;
  }
  return 'unknown';
}

export function getHarmonyBridgeInfo(): HarmonyOSBridgeInfo | null {
  const bridge = getHarmonyNativeBridge();
  if (!bridge?.getBridgeInfo) return null;
  try {
    const data = parseBridgePayload(bridge.getBridgeInfo());
    if (!data) return null;
    return {
      platform: 'harmonyos',
      bridgeVersion: typeof data.bridgeVersion === 'string' ? data.bridgeVersion : '',
      generation: normalizeGeneration(data.generation),
      distributionOSName: typeof data.distributionOSName === 'string' ? data.distributionOSName : '',
      distributionOSVersion:
        typeof data.distributionOSVersion === 'string' ? data.distributionOSVersion : '',
      osFullName: typeof data.osFullName === 'string' ? data.osFullName : '',
      sdkApiVersion: typeof data.sdkApiVersion === 'number' ? data.sdkApiVersion : null,
      arkWebHybrid: Boolean(data.arkWebHybrid),
      nativeCameraEngineImplemented: Boolean(data.nativeCameraEngineImplemented),
      modules: Array.isArray(data.modules)
        ? data.modules.filter((m): m is string => typeof m === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

/**
 * Inspects both the native ArkWeb bridge (when running in HarmonyOS NEXT Stage Model)
 * and browser User-Agent signals (for dual-framework HarmonyOS 2/3/4 vs OpenHarmony).
 */
export function detectHarmonyOSRuntime(): HarmonyOSRuntimeInfo {
  const bridgeInfo = getHarmonyBridgeInfo();
  const hasNativeBridge = hasHarmonyNativeBridge();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const uaLower = ua.toLowerCase();

  const arkWebDetected = uaLower.includes('arkweb') || Boolean(bridgeInfo?.arkWebHybrid);
  const hasHarmonyToken = uaLower.includes('harmonyos');
  const hasOpenHarmonyToken = uaLower.includes('openharmony');
  const hasAndroidToken = uaLower.includes('android');

  if (bridgeInfo) {
    return {
      isHarmonyOS: true,
      generation: bridgeInfo.generation !== 'unknown' ? bridgeInfo.generation : 'harmonyos-next',
      osFullName: bridgeInfo.osFullName,
      distributionOSName: bridgeInfo.distributionOSName,
      distributionOSVersion: bridgeInfo.distributionOSVersion,
      sdkApiVersion: bridgeInfo.sdkApiVersion,
      arkWebDetected,
      hasNativeBridge,
      isArkWebHybrid: bridgeInfo.arkWebHybrid,
    };
  }

  if (hasNativeBridge) {
    return {
      isHarmonyOS: true,
      generation: 'harmonyos-next',
      osFullName: '',
      distributionOSName: 'HarmonyOS',
      distributionOSVersion: '',
      sdkApiVersion: null,
      arkWebDetected: true,
      hasNativeBridge: true,
      isArkWebHybrid: true,
    };
  }

  if (hasOpenHarmonyToken && !hasAndroidToken) {
    const versionMatch = ua.match(/OpenHarmony\s+([\d.]+)/i);
    return {
      isHarmonyOS: true,
      generation: hasHarmonyToken ? 'harmonyos-next' : 'openharmony',
      osFullName: versionMatch ? `OpenHarmony ${versionMatch[1]}` : 'OpenHarmony',
      distributionOSName: hasHarmonyToken ? 'HarmonyOS' : 'OpenHarmony',
      distributionOSVersion: versionMatch ? versionMatch[1] : '',
      sdkApiVersion: null,
      arkWebDetected,
      hasNativeBridge: false,
      isArkWebHybrid: false,
    };
  }

  if (hasHarmonyToken) {
    const versionMatch = ua.match(/HarmonyOS\s+([\d.]+)/i);
    const parsedMajor = versionMatch ? Number(versionMatch[1].split('.')[0]) : NaN;
    const isNextByVersion = Number.isFinite(parsedMajor) && parsedMajor >= 5 && !hasAndroidToken;
    return {
      isHarmonyOS: true,
      generation: isNextByVersion ? 'harmonyos-next' : hasAndroidToken ? 'harmonyos-legacy-aosp' : 'unknown',
      osFullName: versionMatch ? `HarmonyOS ${versionMatch[1]}` : 'HarmonyOS',
      distributionOSName: 'HarmonyOS',
      distributionOSVersion: versionMatch ? versionMatch[1] : '',
      sdkApiVersion: null,
      arkWebDetected,
      hasNativeBridge: false,
      isArkWebHybrid: false,
    };
  }

  if (arkWebDetected && !hasAndroidToken) {
    return {
      isHarmonyOS: true,
      generation: 'harmonyos-next',
      osFullName: 'HarmonyOS',
      distributionOSName: 'HarmonyOS',
      distributionOSVersion: '',
      sdkApiVersion: null,
      arkWebDetected: true,
      hasNativeBridge: false,
      isArkWebHybrid: false,
    };
  }

  return {
    isHarmonyOS: false,
    generation: 'unknown',
    osFullName: '',
    distributionOSName: '',
    distributionOSVersion: '',
    sdkApiVersion: null,
    arkWebDetected: false,
    hasNativeBridge: false,
    isArkWebHybrid: false,
  };
}

export async function queryHarmonyDeviceCapabilities(): Promise<Record<string, unknown> | null> {
  const bridge = getHarmonyNativeBridge();
  if (!bridge?.getDeviceCapabilities) return null;
  try {
    return parseBridgePayload(bridge.getDeviceCapabilities());
  } catch {
    return null;
  }
}

export async function queryHarmonyHardwareLayoutInfo(): Promise<Record<string, unknown> | null> {
  const bridge = getHarmonyNativeBridge();
  if (!bridge?.getHardwareLayoutInfo) return null;
  try {
    return parseBridgePayload(bridge.getHardwareLayoutInfo());
  } catch {
    return null;
  }
}

export async function queryHarmonyRingerMode(): Promise<{
  ringerMode: 'normal' | 'vibrate' | 'silent' | 'unknown';
  supported: boolean;
  reason?: string;
} | null> {
  const bridge = getHarmonyNativeBridge();
  if (!bridge?.getRingerMode) return null;
  try {
    const data = parseBridgePayload(bridge.getRingerMode());
    if (!data) return null;
    const mode = data.ringerMode;
    const ringerMode =
      mode === 'normal' || mode === 'vibrate' || mode === 'silent' ? mode : 'unknown';
    return {
      ringerMode,
      supported: Boolean(data.supported),
      reason: typeof data.reason === 'string' ? data.reason : undefined,
    };
  } catch {
    return null;
  }
}

export async function triggerHarmonyHaptic(style: HarmonyBridgeHapticStyle): Promise<boolean> {
  const bridge = getHarmonyNativeBridge();
  if (!bridge?.triggerHaptic) return false;
  try {
    const data = parseBridgePayload(bridge.triggerHaptic(style));
    return Boolean(data?.triggered);
  } catch {
    return false;
  }
}

export async function setHarmonyCameraControlActive(enabled: boolean): Promise<{
  active: boolean;
  supported: boolean;
  reason?: string;
} | null> {
  const bridge = getHarmonyNativeBridge();
  if (!bridge?.setCameraControlActive) return null;
  try {
    const data = parseBridgePayload(bridge.setCameraControlActive(enabled));
    if (!data) return null;
    return {
      active: Boolean(data.active),
      supported: Boolean(data.supported),
      reason: typeof data.reason === 'string' ? data.reason : undefined,
    };
  } catch {
    return null;
  }
}

export async function queryHarmonySupportedFeatures(): Promise<HarmonyFeatureCompatibility | null> {
  const bridge = getHarmonyNativeBridge();
  if (!bridge?.getSupportedFeatures) return null;
  try {
    const data = parseBridgePayload(bridge.getSupportedFeatures());
    if (!data) return null;
    return data as unknown as HarmonyFeatureCompatibility;
  } catch {
    return null;
  }
}
