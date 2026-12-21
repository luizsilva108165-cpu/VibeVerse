import { Capacitor } from '@capacitor/core';
import {
  detectHarmonyOSRuntime,
  hasHarmonyNativeBridge,
  queryHarmonyDeviceCapabilities,
  type HarmonyOSRuntimeInfo,
} from './platform/harmonyosBridge';

export type DetectedPlatform = 'android' | 'ios' | 'harmonyos' | 'web';

export type ManufacturerFamily =
  | 'samsung'
  | 'motorola'
  | 'xiaomi-family'
  | 'google-pixel'
  | 'huawei-harmonyos'
  | 'other-android'
  | 'apple'
  | 'web';

export type ThermalLevel =
  | 'nominal'
  | 'light'
  | 'moderate'
  | 'severe'
  | 'critical'
  | 'unknown';

export type AdaptiveProfileId = 'entry' | 'balanced' | 'high' | 'flagship';

export interface GpuCapabilities {
  webglSupported: boolean;
  webgl2Supported: boolean;
  vendor: string | null;
  renderer: string | null;
  maxTextureSize: number;
  maxRenderbufferSize: number;
  maxViewportDim: number;
  maxFragmentUniformVectors: number;
  likelySoftwareRenderer: boolean;
  likelyEntryGpu: boolean;
}

export interface VideoEncoderCapabilities {
  hardwareAvcEncoder: boolean;
  hardwareHevcEncoder: boolean;
  hardwareVp9Encoder: boolean;
  hardwareVp8Encoder: boolean;
  encoderNames: string[];
  mediaRecorderSupported: boolean;
  supportsMp4H264: boolean;
  supportsWebmH264: boolean;
  supportsWebmVp9: boolean;
  supportsWebmVp8: boolean;
  preferHardwareH264: boolean;
  recommendedMimeType: string;
}

export interface CompatibilityQuirks {
  family: ManufacturerFamily;
  preferHardwareH264: boolean;
  throttleBgCanvasCopy: boolean;
  avoidCpuBlurFilters: boolean;
  conservativeMaxPreviewDim: number;
  notes: string[];
}

export interface DeviceIntelligenceReport {
  timestampMs: number;
  platform: DetectedPlatform;
  isNativeApp: boolean;
  manufacturer: string;
  brand: string;
  model: string;
  hardware: string;
  socModel: string;
  osVersion: string;
  sdkInt: number | null;
  supportedAbis: string[];
  cpuCores: number;
  totalMemoryMb: number | null;
  availableMemoryMb: number | null;
  memoryClassMb: number | null;
  isLowRamDevice: boolean;
  lowMemory: boolean;
  jsHeapUsedMb: number | null;
  thermalStatus: ThermalLevel;
  isPowerSaveMode: boolean;
  batteryLevelPct: number | null;
  batteryCharging: boolean | null;
  screenWidthPx: number;
  screenHeightPx: number;
  pixelRatio: number;
  refreshRateHz: number | null;
  cameraCount: number | null;
  cameraHardwareLevel: string;
  hasDepthSensor: boolean;
  depthSensorKind: 'tof' | 'lidar' | 'truedepth' | 'none' | 'unknown';
  gpu: GpuCapabilities;
  encoders: VideoEncoderCapabilities;
  quirks: CompatibilityQuirks;
  recommendedProfile: AdaptiveProfileId;
  profileRationale: string;
  harmonyos?: HarmonyOSRuntimeInfo;
}

interface NativeVibeVerseDevice {
  getDeviceCapabilities?: () => Promise<Record<string, unknown>>;
}

let cachedGpuCaps: GpuCapabilities | null = null;
let cachedReport: DeviceIntelligenceReport | null = null;

function getNativeDevicePlugin(): NativeVibeVerseDevice | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { VibeVerseDevice?: NativeVibeVerseDevice } };
  }).Capacitor;
  return cap?.Plugins?.VibeVerseDevice ?? null;
}

export function getJsHeapUsedMb(): number | null {
  if (typeof performance === 'undefined') return null;
  const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
  return Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
}

function normalizeThermal(raw: unknown): ThermalLevel {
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

function normalizePlatform(): DetectedPlatform {
  const harmony = detectHarmonyOSRuntime();
  if (harmony.isHarmonyOS) return 'harmonyos';
  const p = Capacitor.getPlatform();
  if (p === 'android') return 'android';
  if (p === 'ios') return 'ios';
  return 'web';
}

/**
 * Probes genuine WebGL capabilities once and immediately releases the probe context
 * so we never leak GPU contexts inside mobile WebViews.
 */
export function probeGpuCapabilities(forceRefresh = false): GpuCapabilities {
  if (cachedGpuCaps && !forceRefresh) return cachedGpuCaps;

  const fallback: GpuCapabilities = {
    webglSupported: false,
    webgl2Supported: false,
    vendor: null,
    renderer: null,
    maxTextureSize: 0,
    maxRenderbufferSize: 0,
    maxViewportDim: 0,
    maxFragmentUniformVectors: 0,
    likelySoftwareRenderer: false,
    likelyEntryGpu: false,
  };

  if (typeof document === 'undefined') {
    cachedGpuCaps = fallback;
    return fallback;
  }

  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;

  try {
    canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;

    const gl2 = canvas.getContext('webgl2', { antialias: false }) as WebGL2RenderingContext | null;
    const webgl2Supported = Boolean(gl2);
    gl = gl2 || (canvas.getContext('webgl', { antialias: false }) as WebGLRenderingContext | null);

    if (!gl) {
      cachedGpuCaps = fallback;
      return fallback;
    }

    let vendor: string | null = null;
    let renderer: string | null = null;
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const rawVendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
        const rawRenderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        if (typeof rawVendor === 'string' && rawVendor.trim()) vendor = rawVendor.trim();
        if (typeof rawRenderer === 'string' && rawRenderer.trim()) renderer = rawRenderer.trim();
      }
    } catch {
      // Extensions may be blocked for privacy
    }

    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
    const maxRenderbufferSize = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 0;
    const vpDims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
    const maxViewportDim = vpDims && vpDims.length > 0 ? Math.max(vpDims[0] || 0, vpDims[1] || 0) : 0;
    const maxFragmentUniformVectors = Number(gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)) || 0;

    const rendererLower = (renderer || '').toLowerCase();
    const likelySoftwareRenderer =
      rendererLower.includes('swiftshader') ||
      rendererLower.includes('llvmpipe') ||
      rendererLower.includes('software') ||
      rendererLower.includes('subzero');

    // Broad GPU family heuristics (never tied to a single phone model)
    const likelyEntryGpu =
      likelySoftwareRenderer ||
      (maxTextureSize > 0 && maxTextureSize <= 4096) ||
      /mali-g5[0-2]|mali-g3[0-9]|mali-t|powervr\s*ge8|adreno\s*\(tm\)\s*(3|4|50[0-9]|61[0-5])/.test(
        rendererLower
      );

    cachedGpuCaps = {
      webglSupported: true,
      webgl2Supported,
      vendor,
      renderer,
      maxTextureSize,
      maxRenderbufferSize,
      maxViewportDim,
      maxFragmentUniformVectors,
      likelySoftwareRenderer,
      likelyEntryGpu,
    };
  } catch {
    cachedGpuCaps = fallback;
  } finally {
    try {
      const loseExt = gl?.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    } catch {
      // Ignore release errors
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  return cachedGpuCaps;
}

function detectManufacturerFamily(
  platform: DetectedPlatform,
  manufacturer: string,
  brand: string
): ManufacturerFamily {
  if (platform === 'ios') return 'apple';
  if (platform === 'harmonyos') return 'huawei-harmonyos';
  if (platform === 'web') return 'web';
  const combined = `${manufacturer} ${brand}`.toLowerCase();
  if (combined.includes('samsung')) return 'samsung';
  if (combined.includes('motorola') || combined.includes('moto')) return 'motorola';
  if (
    combined.includes('xiaomi') ||
    combined.includes('redmi') ||
    combined.includes('poco')
  ) {
    return 'xiaomi-family';
  }
  if (combined.includes('google') || combined.includes('pixel')) return 'google-pixel';
  return 'other-android';
}

function probeVideoEncoders(nativeInfo: {
  platform: DetectedPlatform;
  hwAvc: boolean;
  hwHevc: boolean;
  hwVp9: boolean;
  hwVp8: boolean;
  encoderNames: string[];
}): VideoEncoderCapabilities {
  const mediaRecorderSupported =
    typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function';

  const check = (mime: string): boolean => {
    if (!mediaRecorderSupported) return false;
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  };

  const supportsMp4H264 =
    check('video/mp4;codecs=avc1,mp4a.40.2') || check('video/mp4;codecs=avc1') || check('video/mp4');
  const supportsWebmH264 = check('video/webm;codecs=h264,opus') || check('video/webm;codecs=h264');
  const supportsWebmVp9 = check('video/webm;codecs=vp9,opus') || check('video/webm;codecs=vp9');
  const supportsWebmVp8 = check('video/webm;codecs=vp8,opus') || check('video/webm;codecs=vp8');

  // Prefer hardware-accelerated H.264 on mobile devices (or whenever VP9 is not confirmed hardware).
  // Many entry-level Android chipsets (MediaTek Helio, Unisoc, Exynos entry) software-encode VP9,
  // causing severe CPU spikes and freezing during recording.
  const preferHardwareH264 =
    nativeInfo.platform !== 'web'
      ? nativeInfo.hwAvc || !nativeInfo.hwVp9
      : !nativeInfo.hwVp9 && (supportsMp4H264 || supportsWebmH264);

  let recommendedMimeType = 'video/webm';
  if (preferHardwareH264) {
    if (check('video/mp4;codecs=avc1,mp4a.40.2')) recommendedMimeType = 'video/mp4;codecs=avc1,mp4a.40.2';
    else if (check('video/mp4;codecs=avc1')) recommendedMimeType = 'video/mp4;codecs=avc1';
    else if (check('video/webm;codecs=h264,opus')) recommendedMimeType = 'video/webm;codecs=h264,opus';
    else if (check('video/webm;codecs=h264')) recommendedMimeType = 'video/webm;codecs=h264';
    else if (supportsWebmVp8) recommendedMimeType = 'video/webm;codecs=vp8,opus';
    else if (supportsWebmVp9) recommendedMimeType = 'video/webm;codecs=vp9,opus';
    else if (supportsMp4H264) recommendedMimeType = 'video/mp4';
  } else {
    if (check('video/webm;codecs=vp9,opus')) recommendedMimeType = 'video/webm;codecs=vp9,opus';
    else if (check('video/mp4;codecs=avc1,mp4a.40.2')) recommendedMimeType = 'video/mp4;codecs=avc1,mp4a.40.2';
    else if (supportsWebmH264) recommendedMimeType = 'video/webm;codecs=h264';
    else if (supportsWebmVp8) recommendedMimeType = 'video/webm;codecs=vp8';
  }

  return {
    hardwareAvcEncoder: nativeInfo.hwAvc,
    hardwareHevcEncoder: nativeInfo.hwHevc,
    hardwareVp9Encoder: nativeInfo.hwVp9,
    hardwareVp8Encoder: nativeInfo.hwVp8,
    encoderNames: nativeInfo.encoderNames,
    mediaRecorderSupported,
    supportsMp4H264,
    supportsWebmH264,
    supportsWebmVp9,
    supportsWebmVp8,
    preferHardwareH264,
    recommendedMimeType,
  };
}

function buildCompatibilityQuirks(params: {
  family: ManufacturerFamily;
  platform: DetectedPlatform;
  gpu: GpuCapabilities;
  totalMemoryMb: number | null;
  isLowRamDevice: boolean;
  cameraHardwareLevel: string;
  encoders: VideoEncoderCapabilities;
  harmonyos?: HarmonyOSRuntimeInfo;
}): CompatibilityQuirks {
  const notes: string[] = [];
  const lowMem = params.isLowRamDevice || (params.totalMemoryMb !== null && params.totalMemoryMb < 4400);
  const constrained = lowMem || params.gpu.likelyEntryGpu || params.cameraHardwareLevel === 'legacy';

  const throttleBgCanvasCopy = params.platform !== 'web' || constrained;
  const avoidCpuBlurFilters = params.platform !== 'web' || params.gpu.likelyEntryGpu;
  const preferHardwareH264 = params.encoders.preferHardwareH264;

  if (params.family === 'samsung') {
    notes.push('Samsung WebView: throttle WebGL→2D background copy and downscale portrait blur.');
    if (lowMem || params.gpu.likelyEntryGpu) {
      notes.push('Entry-tier Samsung profile: prefer hardware H.264 encoder over software VP9.');
    }
  } else if (params.family === 'xiaomi-family') {
    notes.push('Xiaomi/Redmi/POCO: aggressive thermal & memory limits — enable conservative GC/buffer reuse.');
  } else if (params.family === 'motorola') {
    notes.push('Motorola: guard Camera2 legacy/limited devices and prefer H.264 hardware encoding.');
  } else if (params.family === 'google-pixel') {
    notes.push('Google Pixel: verify dynamic thermal state and WebGL2 capabilities cleanly.');
  } else if (params.family === 'apple') {
    notes.push('Apple iOS WKWebView: downscale CPU blur, respect Low Power Mode, prefer MP4/H.264.');
  } else if (params.family === 'huawei-harmonyos') {
    if (params.harmonyos?.generation === 'harmonyos-next') {
      notes.push('HarmonyOS NEXT ArkWeb: throttle background canvas copy, prefer hardware H.264, honor thermal & power-save state.');
    } else if (params.harmonyos?.generation === 'harmonyos-legacy-aosp') {
      notes.push('HarmonyOS 2–4 (AOSP-compatible WebView): use capability-driven H.264 preference and thermal guards.');
    } else {
      notes.push('HarmonyOS/OpenHarmony runtime: capability-driven adaptive profile; avoid assuming Android APIs.');
    }
  } else if (params.family === 'other-android') {
    notes.push('Generic Android WebView: use capability-driven H.264 preference and thermal guards.');
  }

  if (params.gpu.likelySoftwareRenderer) {
    notes.push('Software WebGL renderer detected — capping internal preview resolution.');
  }
  if (params.cameraHardwareLevel === 'legacy') {
    notes.push('Camera2 LEGACY level reported — using conservative preview resolution.');
  }

  const conservativeMaxPreviewDim = params.gpu.likelySoftwareRenderer
    ? 540
    : constrained
      ? 720
      : 1280;

  return {
    family: params.family,
    preferHardwareH264,
    throttleBgCanvasCopy,
    avoidCpuBlurFilters,
    conservativeMaxPreviewDim,
    notes,
  };
}

function classifyAdaptiveProfile(params: {
  platform: DetectedPlatform;
  cpuCores: number;
  totalMemoryMb: number | null;
  availableMemoryMb: number | null;
  isLowRamDevice: boolean;
  lowMemory: boolean;
  isPowerSaveMode: boolean;
  thermalStatus: ThermalLevel;
  gpu: GpuCapabilities;
  encoders: VideoEncoderCapabilities;
  cameraHardwareLevel: string;
}): { profile: AdaptiveProfileId; rationale: string } {
  const {
    cpuCores,
    totalMemoryMb,
    availableMemoryMb,
    isLowRamDevice,
    lowMemory,
    isPowerSaveMode,
    thermalStatus,
    gpu,
    encoders,
    cameraHardwareLevel,
  } = params;

  if (thermalStatus === 'severe' || thermalStatus === 'critical') {
    return { profile: 'entry', rationale: `Thermal state is ${thermalStatus}` };
  }
  if (lowMemory || isLowRamDevice) {
    return { profile: 'entry', rationale: 'System reports low-RAM / memory pressure' };
  }
  if (gpu.likelySoftwareRenderer) {
    return { profile: 'entry', rationale: 'Software WebGL renderer detected' };
  }
  if (
    (totalMemoryMb !== null && totalMemoryMb <= 4250) ||
    (availableMemoryMb !== null && availableMemoryMb < 550) ||
    gpu.likelyEntryGpu ||
    cameraHardwareLevel === 'legacy' ||
    cpuCores <= 4
  ) {
    return {
      profile: 'entry',
      rationale: 'Constrained RAM/GPU/CPU or legacy camera tier detected',
    };
  }
  if (isPowerSaveMode || thermalStatus === 'moderate') {
    return {
      profile: 'balanced',
      rationale: isPowerSaveMode ? 'Power-saving mode active' : 'Thermal state moderate',
    };
  }
  if (
    cpuCores >= 8 &&
    (totalMemoryMb === null || totalMemoryMb >= 9000) &&
    gpu.webgl2Supported &&
    gpu.maxTextureSize >= 8192 &&
    !gpu.likelyEntryGpu &&
    (encoders.hardwareHevcEncoder || encoders.hardwareVp9Encoder) &&
    (params.platform === 'ios' || cameraHardwareLevel === 'full' || cameraHardwareLevel === 'level3')
  ) {
    return {
      profile: 'flagship',
      rationale: 'High RAM, WebGL2, HW encoders, and full camera hardware tier',
    };
  }
  if (
    cpuCores >= 6 &&
    (totalMemoryMb === null || totalMemoryMb >= 5800) &&
    gpu.webgl2Supported &&
    !gpu.likelyEntryGpu
  ) {
    return {
      profile: 'high',
      rationale: 'Strong multi-core CPU, memory headroom, and WebGL2 GPU',
    };
  }
  return {
    profile: 'balanced',
    rationale: 'Mid-range capability profile based on measured limits',
  };
}

export async function queryBatteryStatusWeb(): Promise<{
  levelPct: number | null;
  charging: boolean | null;
}> {
  if (typeof navigator === 'undefined') return { levelPct: null, charging: null };
  const nav = navigator as unknown as {
    getBattery?: () => Promise<{ level?: number; charging?: boolean }>;
  };
  if (typeof nav.getBattery !== 'function') {
    return { levelPct: null, charging: null };
  }
  try {
    const bat = await nav.getBattery();
    return {
      levelPct: typeof bat.level === 'number' ? Math.round(bat.level * 100) : null,
      charging: typeof bat.charging === 'boolean' ? bat.charging : null,
    };
  } catch {
    return { levelPct: null, charging: null };
  }
}

export function getCachedDeviceIntelligence(): DeviceIntelligenceReport | null {
  return cachedReport;
}

export async function inspectDeviceIntelligence(
  options: { forceGpuProbe?: boolean } = {}
): Promise<DeviceIntelligenceReport> {
  const harmony = detectHarmonyOSRuntime();
  const platform = normalizePlatform();
  const isNativeApp = Capacitor.isNativePlatform() || hasHarmonyNativeBridge();
  const gpu = probeGpuCapabilities(options.forceGpuProbe);

  const fallbackCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const navMemGb =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as { deviceMemory?: number }).deviceMemory
      : undefined;

  let manufacturer = platform === 'ios' ? 'Apple' : '';
  let brand = platform === 'ios' ? 'Apple' : '';
  let model = '';
  let hardware = '';
  let socModel = '';
  let osVersion = harmony.isHarmonyOS
    ? harmony.distributionOSVersion
      ? `${harmony.distributionOSName || 'HarmonyOS'} ${harmony.distributionOSVersion}`
      : harmony.osFullName
    : '';
  let sdkInt: number | null = harmony.sdkApiVersion;
  let supportedAbis: string[] = [];
  let cpuCores = fallbackCores;
  let totalMemoryMb: number | null =
    typeof navMemGb === 'number' ? Math.round(navMemGb * 1024) : null;
  let availableMemoryMb: number | null = null;
  let memoryClassMb: number | null = null;
  let isLowRamDevice = false;
  let lowMemory = typeof navMemGb === 'number' ? navMemGb <= 2 : false;
  let thermalStatus: ThermalLevel = 'unknown';
  let isPowerSaveMode = false;
  let batteryLevelPct: number | null = null;
  let batteryCharging: boolean | null = null;
  let refreshRateHz: number | null = null;
  let cameraCount: number | null = null;
  let cameraHardwareLevel = 'unknown';
  let hasDepthSensor = false;
  let depthSensorKind: DeviceIntelligenceReport['depthSensorKind'] = 'none';
  let hwAvc = false;
  let hwHevc = false;
  let hwVp9 = false;
  let hwVp8 = false;
  let encoderNames: string[] = [];

  const applyRawNativeCaps = (raw: Record<string, unknown>): void => {
    if (typeof raw.manufacturer === 'string' && raw.manufacturer) manufacturer = raw.manufacturer;
    if (typeof raw.brand === 'string' && raw.brand) brand = raw.brand;
    if (typeof raw.model === 'string' && raw.model) model = raw.model;
    if (typeof raw.hardware === 'string' && raw.hardware) hardware = raw.hardware;
    if (typeof raw.socModel === 'string' && raw.socModel) socModel = raw.socModel;
    if (typeof raw.osVersion === 'string' && raw.osVersion) osVersion = raw.osVersion;
    if (typeof raw.sdkInt === 'number') sdkInt = raw.sdkInt;
    if (Array.isArray(raw.supportedAbis)) {
      supportedAbis = raw.supportedAbis.filter((s): s is string => typeof s === 'string');
    }
    if (typeof raw.cpuCores === 'number' && raw.cpuCores > 0) cpuCores = raw.cpuCores;
    if (typeof raw.totalMemoryMb === 'number') totalMemoryMb = Math.round(raw.totalMemoryMb);
    if (typeof raw.availableMemoryMb === 'number') {
      availableMemoryMb = Math.round(raw.availableMemoryMb);
    }
    if (typeof raw.memoryClassMb === 'number') memoryClassMb = Math.round(raw.memoryClassMb);
    isLowRamDevice = Boolean(raw.isLowRamDevice);
    lowMemory = Boolean(raw.lowMemory);
    thermalStatus = normalizeThermal(raw.thermalStatus ?? raw.thermalState);
    isPowerSaveMode = Boolean(raw.isPowerSaveMode);
    if (typeof raw.batteryLevelPct === 'number') batteryLevelPct = raw.batteryLevelPct;
    if (typeof raw.batteryCharging === 'boolean') batteryCharging = raw.batteryCharging;
    if (typeof raw.refreshRateHz === 'number' && raw.refreshRateHz >= 24) {
      refreshRateHz = Math.round(raw.refreshRateHz * 10) / 10;
    }
    if (typeof raw.cameraCount === 'number') cameraCount = raw.cameraCount;
    if (typeof raw.cameraHardwareLevel === 'string') {
      cameraHardwareLevel = raw.cameraHardwareLevel;
    }
    hasDepthSensor = Boolean(raw.hasDepthSensor);
    if (
      raw.depthSensorKind === 'tof' ||
      raw.depthSensorKind === 'lidar' ||
      raw.depthSensorKind === 'truedepth' ||
      raw.depthSensorKind === 'none'
    ) {
      depthSensorKind = raw.depthSensorKind;
    } else {
      depthSensorKind = hasDepthSensor ? 'unknown' : 'none';
    }
    hwAvc = Boolean(raw.hardwareAvcEncoder);
    hwHevc = Boolean(raw.hardwareHevcEncoder);
    hwVp9 = Boolean(raw.hardwareVp9Encoder);
    hwVp8 = Boolean(raw.hardwareVp8Encoder);
    if (Array.isArray(raw.encoderNames)) {
      encoderNames = raw.encoderNames
        .filter((n): n is string => typeof n === 'string')
        .slice(0, 8);
    }
  };

  if (hasHarmonyNativeBridge()) {
    try {
      const rawHarmony = await queryHarmonyDeviceCapabilities();
      if (rawHarmony) applyRawNativeCaps(rawHarmony);
    } catch {
      // Graceful fallback to browser-exposed data
    }
  } else {
    const plugin = getNativeDevicePlugin();
    if (plugin?.getDeviceCapabilities && Capacitor.isNativePlatform()) {
      try {
        const raw = await plugin.getDeviceCapabilities();
        applyRawNativeCaps(raw);
      } catch {
        // Graceful fallback to browser-exposed data
      }
    }
  }


  if (batteryLevelPct === null && !isNativeApp) {
    const webBat = await queryBatteryStatusWeb();
    batteryLevelPct = webBat.levelPct;
    batteryCharging = webBat.charging;
  }

  const pixelRatio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const screenWidthPx =
    typeof window !== 'undefined' ? Math.round((window.screen?.width || window.innerWidth) * pixelRatio) : 0;
  const screenHeightPx =
    typeof window !== 'undefined' ? Math.round((window.screen?.height || window.innerHeight) * pixelRatio) : 0;

  const encoders = probeVideoEncoders({
    platform,
    hwAvc,
    hwHevc,
    hwVp9,
    hwVp8,
    encoderNames,
  });

  const family = detectManufacturerFamily(platform, manufacturer, brand);
  const quirks = buildCompatibilityQuirks({
    family,
    platform,
    gpu,
    totalMemoryMb,
    isLowRamDevice,
    cameraHardwareLevel,
    encoders,
    harmonyos: harmony.isHarmonyOS ? harmony : undefined,
  });

  const { profile, rationale } = classifyAdaptiveProfile({
    platform,
    cpuCores,
    totalMemoryMb,
    availableMemoryMb,
    isLowRamDevice,
    lowMemory,
    isPowerSaveMode,
    thermalStatus,
    gpu,
    encoders,
    cameraHardwareLevel,
  });

  cachedReport = {
    timestampMs: Date.now(),
    platform,
    isNativeApp,
    manufacturer,
    brand,
    model,
    hardware,
    socModel,
    osVersion,
    sdkInt,
    supportedAbis,
    cpuCores,
    totalMemoryMb,
    availableMemoryMb,
    memoryClassMb,
    isLowRamDevice,
    lowMemory,
    jsHeapUsedMb: getJsHeapUsedMb(),
    thermalStatus,
    isPowerSaveMode,
    batteryLevelPct,
    batteryCharging,
    screenWidthPx,
    screenHeightPx,
    pixelRatio,
    refreshRateHz,
    cameraCount,
    cameraHardwareLevel,
    hasDepthSensor,
    depthSensorKind,
    gpu,
    encoders,
    quirks,
    recommendedProfile: profile,
    profileRationale: rationale,
    harmonyos: harmony.isHarmonyOS ? harmony : undefined,
  };

  return cachedReport;
}
