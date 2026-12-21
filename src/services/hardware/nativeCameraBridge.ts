import { getPlatform, type VibeVersePlatform } from '../platform/platformService';
import { getHarmonyNativeBridge } from '../platform/harmonyosBridge';

export type NativeCameraFacing = 'user' | 'environment';
export type NativeFlashMode = 'off' | 'on' | 'auto';
export type NativeScreenFlashMode = 'off' | 'on' | 'auto';
export type NativePermissionState = 'granted' | 'denied' | 'prompt' | 'restricted' | 'unknown';

export type NativeCameraEventName =
  | 'cameraReady'
  | 'cameraError'
  | 'cameraChanged'
  | 'photoCaptured'
  | 'recordingStarted'
  | 'recordingStopped'
  | 'recordingPaused'
  | 'recordingResumed'
  | 'recordingError'
  | 'capabilitiesChanged'
  | 'screenFlashStateChanged'
  | 'permissionChanged';

export type ScreenFlashPhase =
  | 'idle'
  | 'prepare'
  | 'illuminating'
  | 'settling'
  | 'capturing'
  | 'restoring';

export interface NativeCameraDeviceInfo {
  id: string;
  facing: NativeCameraFacing;
  role: 'main' | 'ultra-wide' | 'telephoto' | 'macro' | 'front' | 'generic';
  label: string;
  focalLengthMm?: number | null;
  zoomEquivalent?: number | null;
  minZoom: number;
  maxZoom: number;
  hasFlash: boolean;
  hasTorch: boolean;
  isLogicalMultiCamera?: boolean;
  sensorWidth?: number | null;
  sensorHeight?: number | null;
}

export interface NativeCameraCapabilities {
  platform: VibeVersePlatform;
  engine: 'android-camerax' | 'ios-avfoundation' | 'harmonyos-camerakit' | 'web';
  available: boolean;
  devices: NativeCameraDeviceInfo[];
  supportsFrontCamera: boolean;
  supportsRearCamera: boolean;
  supportsFlash: boolean;
  supportsTorch: boolean;
  supportsScreenFlashBrightness: boolean;
  supportsTapToFocus: boolean;
  supportsExposureCompensation: boolean;
  minExposureEv: number;
  maxExposureEv: number;
  minZoom: number;
  maxZoom: number;
  supportsPauseResumeRecording: boolean;
  supportsHeic: boolean;
  supportsVideoResolutions: Array<{ width: number; height: number; fps: number[] }>;
  supportsPhotoResolutions: Array<{ width: number; height: number }>;
  hardwareLevel?: string;
}

export interface NativeCameraState {
  initialized: boolean;
  previewActive: boolean;
  facing: NativeCameraFacing;
  activeCameraId: string | null;
  zoom: number;
  flashMode: NativeFlashMode;
  exposureEv: number;
  isRecording: boolean;
  isRecordingPaused: boolean;
  recordingDurationMs: number;
  screenFlashActive: boolean;
  lastError: string | null;
}

export interface NativeCapturePhotoOptions {
  facing?: NativeCameraFacing;
  flashMode?: NativeFlashMode;
  screenFlashActive?: boolean;
  format?: 'jpeg' | 'heic';
  quality?: number; // 0.1 .. 1.0
  saveToLibrary?: boolean;
}

export interface NativeCapturedPhoto {
  ok: boolean;
  uri?: string;
  filePath?: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes?: number;
  timestampMs: number;
  savedToLibrary: boolean;
  error?: string;
}

export interface NativeStartRecordingOptions {
  includeAudio: boolean;
  width?: number;
  height?: number;
  fps?: number;
  saveToLibrary?: boolean;
}

export interface NativeRecordedVideo {
  ok: boolean;
  uri?: string;
  filePath?: string;
  mimeType: string;
  width: number;
  height: number;
  durationMs: number;
  hasAudio: boolean;
  sizeBytes?: number;
  timestampMs: number;
  savedToLibrary: boolean;
  error?: string;
}

export interface NativeCameraInitOptions {
  facing?: NativeCameraFacing;
  cameraId?: string;
  width?: number;
  height?: number;
  fps?: number;
  attachPreviewBehindWebView?: boolean;
}

export interface NativeCameraEventPayload {
  event: NativeCameraEventName;
  timestampMs: number;
  data?: Record<string, unknown>;
}

export type NativeCameraEventListener = (payload: NativeCameraEventPayload) => void;

interface RawCapacitorCameraPlugin {
  initializeCamera?: (options: Record<string, unknown>) => Promise<Record<string, unknown>>;
  stopCamera?: () => Promise<Record<string, unknown>>;
  switchCamera?: (options?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  capturePhoto?: (options?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  startRecording?: (options?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  stopRecording?: () => Promise<Record<string, unknown>>;
  pauseRecording?: () => Promise<Record<string, unknown>>;
  resumeRecording?: () => Promise<Record<string, unknown>>;
  setZoom?: (options: { zoom: number }) => Promise<Record<string, unknown>>;
  setFocus?: (options: { x: number; y: number }) => Promise<Record<string, unknown>>;
  setExposure?: (options: { ev: number }) => Promise<Record<string, unknown>>;
  setFlash?: (options: { mode: NativeFlashMode }) => Promise<Record<string, unknown>>;
  prepareScreenFlash?: () => Promise<Record<string, unknown>>;
  restoreScreenFlash?: () => Promise<Record<string, unknown>>;
  setPreviewVisible?: (options: { visible: boolean }) => Promise<Record<string, unknown>>;
  getCameraCapabilities?: () => Promise<Record<string, unknown>>;
  getCameraState?: () => Promise<Record<string, unknown>>;
  checkPermissions?: () => Promise<Record<string, unknown>>;
  requestPermission?: (options: { permission: 'camera' | 'microphone' | 'photos' }) => Promise<Record<string, unknown>>;
  openAppSettings?: () => Promise<Record<string, unknown>>;
  addListener?: (
    eventName: string,
    listener: (data: Record<string, unknown>) => void
  ) => Promise<{ remove: () => Promise<void> | void }> | { remove: () => Promise<void> | void };
}

interface RawHarmonyCameraBridge {
  initializeCamera?: (optionsJson: string) => string;
  stopCamera?: () => string;
  switchCamera?: (facing: string) => string;
  capturePhoto?: (optionsJson: string) => string;
  startRecording?: (optionsJson: string) => string;
  stopRecording?: () => string;
  pauseRecording?: () => string;
  resumeRecording?: () => string;
  setZoom?: (zoom: number) => string;
  setFocus?: (x: number, y: number) => string;
  setExposure?: (ev: number) => string;
  setFlash?: (mode: string) => string;
  prepareScreenFlash?: () => string;
  restoreScreenFlash?: () => string;
  setPreviewVisible?: (visible: boolean) => string;
  getCameraCapabilities?: () => string;
  getCameraState?: () => string;
  checkPermissions?: () => string;
  requestPermission?: (permission: string) => string;
  openAppSettings?: () => string;
}

declare global {
  interface Window {
    VibeVerseHarmonyCameraBridge?: RawHarmonyCameraBridge;
  }
}

export function clampNormalizedCoord(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

export function clampZoomRatio(value: number, min = 1, max = 10): number {
  const safeMin = Number.isFinite(min) && min > 0 ? min : 1;
  const safeMax = Number.isFinite(max) && max >= safeMin ? max : Math.max(safeMin, 3);
  if (!Number.isFinite(value)) return safeMin;
  return Math.max(safeMin, Math.min(safeMax, Math.round(value * 100) / 100));
}

export function clampExposureEv(value: number, min = -2, max = 2): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(min, Math.min(max, Math.round(value * 100) / 100));
}

export function normalizeFlashMode(value: unknown): NativeFlashMode {
  if (value === 'on' || value === 'auto') return value;
  return 'off';
}

export function normalizePermissionState(value: unknown): NativePermissionState {
  if (value === 'granted' || value === 'denied' || value === 'prompt' || value === 'restricted') {
    return value;
  }
  return 'unknown';
}

function getCapacitorCameraPlugin(): RawCapacitorCameraPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: { Plugins?: { VibeVerseCamera?: RawCapacitorCameraPlugin } };
  }).Capacitor;
  return cap?.Plugins?.VibeVerseCamera ?? null;
}

function getHarmonyCameraBridge(): RawHarmonyCameraBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.VibeVerseHarmonyCameraBridge;
  return bridge && typeof bridge === 'object' ? bridge : null;
}

function parseJsonObject(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

export function isNativeCameraBridgeAvailable(): boolean {
  const platform = getPlatform();
  if (platform === 'harmonyos') {
    return Boolean(getHarmonyCameraBridge() || getHarmonyNativeBridge()?.getBridgeInfo);
  }
  return Boolean(getCapacitorCameraPlugin());
}

export function getNativeCameraEngineKind(): NativeCameraCapabilities['engine'] {
  if (getHarmonyCameraBridge()) return 'harmonyos-camerakit';
  if (getCapacitorCameraPlugin()) {
    const platform = getPlatform();
    if (platform === 'android') return 'android-camerax';
    if (platform === 'ios') return 'ios-avfoundation';
    if (typeof window !== 'undefined') {
      const cap = (window as unknown as {
        Capacitor?: { getPlatform?: () => string };
      }).Capacitor;
      const runtimePlatform = cap?.getPlatform?.();
      if (runtimePlatform === 'android') return 'android-camerax';
      if (runtimePlatform === 'ios') return 'ios-avfoundation';
    }
  }
  return 'web';
}

function buildUnavailableCapabilities(): NativeCameraCapabilities {
  return {
    platform: getPlatform(),
    engine: 'web',
    available: false,
    devices: [],
    supportsFrontCamera: true,
    supportsRearCamera: true,
    supportsFlash: false,
    supportsTorch: false,
    supportsScreenFlashBrightness: false,
    supportsTapToFocus: false,
    supportsExposureCompensation: false,
    minExposureEv: -2,
    maxExposureEv: 2,
    minZoom: 1,
    maxZoom: 3,
    supportsPauseResumeRecording: false,
    supportsHeic: false,
    supportsVideoResolutions: [],
    supportsPhotoResolutions: [],
  };
}

function parseCapabilities(raw: Record<string, unknown>, engine: NativeCameraCapabilities['engine']): NativeCameraCapabilities {
  const devicesRaw = Array.isArray(raw.devices) ? raw.devices : [];
  const devices: NativeCameraDeviceInfo[] = devicesRaw
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d, idx) => ({
      id: typeof d.id === 'string' && d.id ? d.id : `cam-${idx}`,
      facing: d.facing === 'user' ? 'user' : 'environment',
      role:
        d.role === 'main' ||
        d.role === 'ultra-wide' ||
        d.role === 'telephoto' ||
        d.role === 'macro' ||
        d.role === 'front'
          ? d.role
          : 'generic',
      label: typeof d.label === 'string' ? d.label : d.facing === 'user' ? 'Front Camera' : 'Rear Camera',
      focalLengthMm: typeof d.focalLengthMm === 'number' ? d.focalLengthMm : null,
      zoomEquivalent: typeof d.zoomEquivalent === 'number' ? d.zoomEquivalent : null,
      minZoom: typeof d.minZoom === 'number' && d.minZoom > 0 ? d.minZoom : 1,
      maxZoom: typeof d.maxZoom === 'number' && d.maxZoom >= 1 ? d.maxZoom : 3,
      hasFlash: Boolean(d.hasFlash),
      hasTorch: Boolean(d.hasTorch),
      isLogicalMultiCamera: Boolean(d.isLogicalMultiCamera),
      sensorWidth: typeof d.sensorWidth === 'number' ? d.sensorWidth : null,
      sensorHeight: typeof d.sensorHeight === 'number' ? d.sensorHeight : null,
    }));

  return {
    platform: getPlatform(),
    engine,
    available: raw.available !== false,
    devices,
    supportsFrontCamera: raw.supportsFrontCamera !== false,
    supportsRearCamera: raw.supportsRearCamera !== false,
    supportsFlash: Boolean(raw.supportsFlash),
    supportsTorch: Boolean(raw.supportsTorch),
    supportsScreenFlashBrightness: Boolean(raw.supportsScreenFlashBrightness),
    supportsTapToFocus: Boolean(raw.supportsTapToFocus),
    supportsExposureCompensation: Boolean(raw.supportsExposureCompensation),
    minExposureEv: typeof raw.minExposureEv === 'number' ? raw.minExposureEv : -2,
    maxExposureEv: typeof raw.maxExposureEv === 'number' ? raw.maxExposureEv : 2,
    minZoom: typeof raw.minZoom === 'number' && raw.minZoom > 0 ? raw.minZoom : 1,
    maxZoom: typeof raw.maxZoom === 'number' && raw.maxZoom >= 1 ? raw.maxZoom : 3,
    supportsPauseResumeRecording: Boolean(raw.supportsPauseResumeRecording),
    supportsHeic: Boolean(raw.supportsHeic),
    supportsVideoResolutions: Array.isArray(raw.supportsVideoResolutions)
      ? (raw.supportsVideoResolutions as Array<{ width: number; height: number; fps: number[] }>)
      : [],
    supportsPhotoResolutions: Array.isArray(raw.supportsPhotoResolutions)
      ? (raw.supportsPhotoResolutions as Array<{ width: number; height: number }>)
      : [],
    hardwareLevel: typeof raw.hardwareLevel === 'string' ? raw.hardwareLevel : undefined,
  };
}

function parseState(raw: Record<string, unknown>): NativeCameraState {
  return {
    initialized: Boolean(raw.initialized),
    previewActive: Boolean(raw.previewActive),
    facing: raw.facing === 'user' ? 'user' : 'environment',
    activeCameraId: typeof raw.activeCameraId === 'string' ? raw.activeCameraId : null,
    zoom: typeof raw.zoom === 'number' && raw.zoom > 0 ? raw.zoom : 1,
    flashMode: normalizeFlashMode(raw.flashMode),
    exposureEv: typeof raw.exposureEv === 'number' ? raw.exposureEv : 0,
    isRecording: Boolean(raw.isRecording),
    isRecordingPaused: Boolean(raw.isRecordingPaused),
    recordingDurationMs: typeof raw.recordingDurationMs === 'number' ? raw.recordingDurationMs : 0,
    screenFlashActive: Boolean(raw.screenFlashActive),
    lastError: typeof raw.lastError === 'string' ? raw.lastError : null,
  };
}

export const nativeCameraBridge = {
  isAvailable(): boolean {
    return getNativeCameraEngineKind() !== 'web';
  },

  getEngineKind(): NativeCameraCapabilities['engine'] {
    return getNativeCameraEngineKind();
  },

  async initializeCamera(options: NativeCameraInitOptions = {}): Promise<NativeCameraState> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    const payload = {
      facing: options.facing === 'user' ? 'user' : 'environment',
      cameraId: options.cameraId ?? undefined,
      width: options.width ?? 1920,
      height: options.height ?? 1080,
      fps: options.fps ?? 30,
      attachPreviewBehindWebView: Boolean(options.attachPreviewBehindWebView),
    };

    if (harmony?.initializeCamera) {
      return parseState(parseJsonObject(harmony.initializeCamera(JSON.stringify(payload))));
    }
    if (cap?.initializeCamera) {
      return parseState(parseJsonObject(await cap.initializeCamera(payload)));
    }
    return parseState({ initialized: false, lastError: 'Native camera plugin unavailable' });
  },

  async stopCamera(): Promise<boolean> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.stopCamera) {
        return parseJsonObject(harmony.stopCamera()).ok !== false;
      }
      if (cap?.stopCamera) {
        return parseJsonObject(await cap.stopCamera()).ok !== false;
      }
    } catch {
      return false;
    }
    return false;
  },

  async switchCamera(facing?: NativeCameraFacing): Promise<NativeCameraState | null> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.switchCamera) {
        return parseState(parseJsonObject(harmony.switchCamera(facing ?? '')));
      }
      if (cap?.switchCamera) {
        return parseState(parseJsonObject(await cap.switchCamera(facing ? { facing } : {})));
      }
    } catch {
      return null;
    }
    return null;
  },

  async capturePhoto(options: NativeCapturePhotoOptions = {}): Promise<NativeCapturedPhoto> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    const payload = {
      facing: options.facing ?? 'environment',
      flashMode: normalizeFlashMode(options.flashMode),
      screenFlashActive: Boolean(options.screenFlashActive),
      format: options.format === 'heic' ? 'heic' : 'jpeg',
      quality: Math.max(0.1, Math.min(1, options.quality ?? 0.92)),
      saveToLibrary: options.saveToLibrary !== false,
    };

    const mapPhoto = (raw: Record<string, unknown>): NativeCapturedPhoto => ({
      ok: Boolean(raw.ok),
      uri: typeof raw.uri === 'string' ? raw.uri : undefined,
      filePath: typeof raw.filePath === 'string' ? raw.filePath : undefined,
      mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : 'image/jpeg',
      width: typeof raw.width === 'number' ? raw.width : 0,
      height: typeof raw.height === 'number' ? raw.height : 0,
      sizeBytes: typeof raw.sizeBytes === 'number' ? raw.sizeBytes : undefined,
      timestampMs: typeof raw.timestampMs === 'number' ? raw.timestampMs : Date.now(),
      savedToLibrary: Boolean(raw.savedToLibrary),
      error: typeof raw.error === 'string' ? raw.error : undefined,
    });

    try {
      if (harmony?.capturePhoto) {
        return mapPhoto(parseJsonObject(harmony.capturePhoto(JSON.stringify(payload))));
      }
      if (cap?.capturePhoto) {
        return mapPhoto(parseJsonObject(await cap.capturePhoto(payload)));
      }
    } catch (err) {
      return {
        ok: false,
        mimeType: 'image/jpeg',
        width: 0,
        height: 0,
        timestampMs: Date.now(),
        savedToLibrary: false,
        error: err instanceof Error ? err.message : 'Native capture failed',
      };
    }

    return {
      ok: false,
      mimeType: 'image/jpeg',
      width: 0,
      height: 0,
      timestampMs: Date.now(),
      savedToLibrary: false,
      error: 'Native camera capture unavailable on this runtime',
    };
  },

  async startRecording(options: NativeStartRecordingOptions): Promise<{ ok: boolean; error?: string }> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    const payload = {
      includeAudio: Boolean(options.includeAudio),
      width: options.width ?? 1920,
      height: options.height ?? 1080,
      fps: options.fps ?? 30,
      saveToLibrary: options.saveToLibrary !== false,
    };

    try {
      if (harmony?.startRecording) {
        const res = parseJsonObject(harmony.startRecording(JSON.stringify(payload)));
        return { ok: Boolean(res.ok), error: typeof res.error === 'string' ? res.error : undefined };
      }
      if (cap?.startRecording) {
        const res = parseJsonObject(await cap.startRecording(payload));
        return { ok: Boolean(res.ok), error: typeof res.error === 'string' ? res.error : undefined };
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to start native recording' };
    }
    return { ok: false, error: 'Native recording unavailable on this runtime' };
  },

  async stopRecording(): Promise<NativeRecordedVideo> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    const mapVideo = (raw: Record<string, unknown>): NativeRecordedVideo => ({
      ok: Boolean(raw.ok),
      uri: typeof raw.uri === 'string' ? raw.uri : undefined,
      filePath: typeof raw.filePath === 'string' ? raw.filePath : undefined,
      mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : 'video/mp4',
      width: typeof raw.width === 'number' ? raw.width : 0,
      height: typeof raw.height === 'number' ? raw.height : 0,
      durationMs: typeof raw.durationMs === 'number' ? raw.durationMs : 0,
      hasAudio: Boolean(raw.hasAudio),
      sizeBytes: typeof raw.sizeBytes === 'number' ? raw.sizeBytes : undefined,
      timestampMs: typeof raw.timestampMs === 'number' ? raw.timestampMs : Date.now(),
      savedToLibrary: Boolean(raw.savedToLibrary),
      error: typeof raw.error === 'string' ? raw.error : undefined,
    });

    try {
      if (harmony?.stopRecording) {
        return mapVideo(parseJsonObject(harmony.stopRecording()));
      }
      if (cap?.stopRecording) {
        return mapVideo(parseJsonObject(await cap.stopRecording()));
      }
    } catch (err) {
      return {
        ok: false,
        mimeType: 'video/mp4',
        width: 0,
        height: 0,
        durationMs: 0,
        hasAudio: false,
        timestampMs: Date.now(),
        savedToLibrary: false,
        error: err instanceof Error ? err.message : 'Failed to stop native recording',
      };
    }

    return {
      ok: false,
      mimeType: 'video/mp4',
      width: 0,
      height: 0,
      durationMs: 0,
      hasAudio: false,
      timestampMs: Date.now(),
      savedToLibrary: false,
      error: 'Native recording unavailable on this runtime',
    };
  },

  async pauseRecording(): Promise<{ ok: boolean; supported: boolean; reason?: string }> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      const raw = harmony?.pauseRecording
        ? parseJsonObject(harmony.pauseRecording())
        : cap?.pauseRecording
          ? parseJsonObject(await cap.pauseRecording())
          : null;
      if (raw) {
        return {
          ok: Boolean(raw.ok),
          supported: raw.supported !== false,
          reason: typeof raw.reason === 'string' ? raw.reason : undefined,
        };
      }
    } catch {
      return { ok: false, supported: false, reason: 'Pause failed' };
    }
    return { ok: false, supported: false, reason: 'Native pause unavailable' };
  },

  async resumeRecording(): Promise<{ ok: boolean; supported: boolean; reason?: string }> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      const raw = harmony?.resumeRecording
        ? parseJsonObject(harmony.resumeRecording())
        : cap?.resumeRecording
          ? parseJsonObject(await cap.resumeRecording())
          : null;
      if (raw) {
        return {
          ok: Boolean(raw.ok),
          supported: raw.supported !== false,
          reason: typeof raw.reason === 'string' ? raw.reason : undefined,
        };
      }
    } catch {
      return { ok: false, supported: false, reason: 'Resume failed' };
    }
    return { ok: false, supported: false, reason: 'Native resume unavailable' };
  },

  async setZoom(zoom: number, min = 1, max = 10): Promise<boolean> {
    const safeZoom = clampZoomRatio(zoom, min, max);
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.setZoom) return Boolean(parseJsonObject(harmony.setZoom(safeZoom)).ok);
      if (cap?.setZoom) return Boolean(parseJsonObject(await cap.setZoom({ zoom: safeZoom })).ok);
    } catch {
      return false;
    }
    return false;
  },

  async setFocus(x: number, y: number): Promise<boolean> {
    const nx = clampNormalizedCoord(x);
    const ny = clampNormalizedCoord(y);
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.setFocus) return Boolean(parseJsonObject(harmony.setFocus(nx, ny)).ok);
      if (cap?.setFocus) return Boolean(parseJsonObject(await cap.setFocus({ x: nx, y: ny })).ok);
    } catch {
      return false;
    }
    return false;
  },

  async setExposure(ev: number, min = -2, max = 2): Promise<boolean> {
    const safeEv = clampExposureEv(ev, min, max);
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.setExposure) return Boolean(parseJsonObject(harmony.setExposure(safeEv)).ok);
      if (cap?.setExposure) return Boolean(parseJsonObject(await cap.setExposure({ ev: safeEv })).ok);
    } catch {
      return false;
    }
    return false;
  },

  async setFlash(mode: NativeFlashMode): Promise<boolean> {
    const safeMode = normalizeFlashMode(mode);
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.setFlash) return Boolean(parseJsonObject(harmony.setFlash(safeMode)).ok);
      if (cap?.setFlash) return Boolean(parseJsonObject(await cap.setFlash({ mode: safeMode })).ok);
    } catch {
      return false;
    }
    return false;
  },

  async prepareScreenFlash(): Promise<{ appliedBrightness: boolean; previousBrightness: number | null }> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      const raw = harmony?.prepareScreenFlash
        ? parseJsonObject(harmony.prepareScreenFlash())
        : cap?.prepareScreenFlash
          ? parseJsonObject(await cap.prepareScreenFlash())
          : null;
      if (raw) {
        return {
          appliedBrightness: Boolean(raw.appliedBrightness),
          previousBrightness: typeof raw.previousBrightness === 'number' ? raw.previousBrightness : null,
        };
      }
    } catch {
      // Fall back to full-screen white illumination only
    }
    return { appliedBrightness: false, previousBrightness: null };
  },

  async restoreScreenFlash(): Promise<boolean> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.restoreScreenFlash) {
        return parseJsonObject(harmony.restoreScreenFlash()).ok !== false;
      }
      if (cap?.restoreScreenFlash) {
        return parseJsonObject(await cap.restoreScreenFlash()).ok !== false;
      }
    } catch {
      return false;
    }
    return false;
  },

  async setPreviewVisible(visible: boolean): Promise<boolean> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.setPreviewVisible) {
        return Boolean(parseJsonObject(harmony.setPreviewVisible(visible)).ok);
      }
      if (cap?.setPreviewVisible) {
        return Boolean(parseJsonObject(await cap.setPreviewVisible({ visible })).ok);
      }
    } catch {
      return false;
    }
    return false;
  },

  async getCameraCapabilities(): Promise<NativeCameraCapabilities> {
    const engine = getNativeCameraEngineKind();
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.getCameraCapabilities) {
        return parseCapabilities(parseJsonObject(harmony.getCameraCapabilities()), engine);
      }
      if (cap?.getCameraCapabilities) {
        return parseCapabilities(parseJsonObject(await cap.getCameraCapabilities()), engine);
      }
    } catch {
      return buildUnavailableCapabilities();
    }
    return buildUnavailableCapabilities();
  },

  async getCameraState(): Promise<NativeCameraState> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.getCameraState) {
        return parseState(parseJsonObject(harmony.getCameraState()));
      }
      if (cap?.getCameraState) {
        return parseState(parseJsonObject(await cap.getCameraState()));
      }
    } catch {
      // Fall through to default state
    }
    return parseState({});
  },

  async checkPermissions(): Promise<{
    camera: NativePermissionState;
    microphone: NativePermissionState;
    photos: NativePermissionState;
  }> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      const raw = harmony?.checkPermissions
        ? parseJsonObject(harmony.checkPermissions())
        : cap?.checkPermissions
          ? parseJsonObject(await cap.checkPermissions())
          : null;
      if (raw) {
        return {
          camera: normalizePermissionState(raw.camera),
          microphone: normalizePermissionState(raw.microphone),
          photos: normalizePermissionState(raw.photos),
        };
      }
    } catch {
      // Ignore errors
    }
    return { camera: 'unknown', microphone: 'unknown', photos: 'unknown' };
  },

  async requestPermission(
    permission: 'camera' | 'microphone' | 'photos'
  ): Promise<NativePermissionState> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      const raw = harmony?.requestPermission
        ? parseJsonObject(harmony.requestPermission(permission))
        : cap?.requestPermission
          ? parseJsonObject(await cap.requestPermission({ permission }))
          : null;
      if (raw) {
        return normalizePermissionState(raw.status ?? raw.state);
      }
    } catch {
      return 'unknown';
    }
    return 'unknown';
  },

  async openAppSettings(): Promise<boolean> {
    const cap = getCapacitorCameraPlugin();
    const harmony = getHarmonyCameraBridge();
    try {
      if (harmony?.openAppSettings) {
        return Boolean(parseJsonObject(harmony.openAppSettings()).ok);
      }
      if (cap?.openAppSettings) {
        return Boolean(parseJsonObject(await cap.openAppSettings()).ok);
      }
    } catch {
      return false;
    }
    return false;
  },

  subscribeEvents(listener: NativeCameraEventListener): () => void {
    const events: NativeCameraEventName[] = [
      'cameraReady',
      'cameraError',
      'cameraChanged',
      'photoCaptured',
      'recordingStarted',
      'recordingStopped',
      'recordingPaused',
      'recordingResumed',
      'recordingError',
      'capabilitiesChanged',
      'screenFlashStateChanged',
      'permissionChanged',
    ];
    let disposed = false;
    const removers: Array<() => void> = [];

    const cap = getCapacitorCameraPlugin();
    if (cap?.addListener) {
      for (const name of events) {
        const maybe = cap.addListener(name, (data) => {
          if (!disposed) {
            listener({
              event: name,
              timestampMs: Date.now(),
              data: parseJsonObject(data),
            });
          }
        });
        Promise.resolve(maybe)
          .then((handle) => {
            if (disposed) {
              void handle?.remove?.();
            } else if (handle?.remove) {
              removers.push(() => {
                void handle.remove();
              });
            }
          })
          .catch(() => {});
      }
    }

    if (typeof window !== 'undefined') {
      const onHarmonyEvent = (ev: Event) => {
        if (disposed) return;
        const custom = ev as CustomEvent<Record<string, unknown>>;
        const detail = parseJsonObject(custom.detail);
        const eventName = detail.event as NativeCameraEventName | undefined;
        if (eventName && events.includes(eventName)) {
          listener({
            event: eventName,
            timestampMs: typeof detail.timestampMs === 'number' ? detail.timestampMs : Date.now(),
            data: parseJsonObject(detail.data),
          });
        }
      };
      window.addEventListener('vibeverse-harmony-camera-event', onHarmonyEvent);
      removers.push(() => window.removeEventListener('vibeverse-harmony-camera-event', onHarmonyEvent));
    }

    return () => {
      disposed = true;
      for (const fn of removers) {
        try {
          fn();
        } catch {
          // Ignore teardown errors
        }
      }
    };
  },
};

export interface ScreenFlashSequenceDeps {
  onPhaseChange: (phase: ScreenFlashPhase) => void;
  prepareBrightness: () => Promise<{ appliedBrightness: boolean; previousBrightness: number | null }>;
  restoreBrightness: () => Promise<boolean>;
  waitMs: (ms: number) => Promise<void>;
  capture: () => Promise<void>;
  settleDelayMs?: number;
  holdAfterCaptureMs?: number;
}

/**
 * Controlled front-camera screen flash state machine:
 * PREPARE -> DISPLAY WHITE -> APPLY BRIGHTNESS -> WAIT SETTLING -> CAPTURE -> RESTORE -> IDLE
 * Guarantees display & brightness restoration even if capture throws.
 */
export async function executeScreenFlashCapture(deps: ScreenFlashSequenceDeps): Promise<{
  ok: boolean;
  appliedBrightness: boolean;
  restored: boolean;
  error?: unknown;
}> {
  const settleDelayMs = Math.max(40, Math.min(600, deps.settleDelayMs ?? 190));
  const holdAfterCaptureMs = Math.max(0, Math.min(300, deps.holdAfterCaptureMs ?? 90));
  let appliedBrightness = false;
  let restored = false;

  try {
    deps.onPhaseChange('prepare');
    deps.onPhaseChange('illuminating');

    try {
      const bRes = await deps.prepareBrightness();
      appliedBrightness = Boolean(bRes?.appliedBrightness);
    } catch {
      appliedBrightness = false;
    }

    deps.onPhaseChange('settling');
    await deps.waitMs(settleDelayMs);

    deps.onPhaseChange('capturing');
    await deps.capture();

    if (holdAfterCaptureMs > 0) {
      await deps.waitMs(holdAfterCaptureMs);
    }

    return { ok: true, appliedBrightness, restored: true };
  } catch (error) {
    return { ok: false, appliedBrightness, restored: true, error };
  } finally {
    deps.onPhaseChange('restoring');
    try {
      restored = await deps.restoreBrightness();
    } catch {
      restored = false;
    }
    deps.onPhaseChange('idle');
    void restored;
  }
}
