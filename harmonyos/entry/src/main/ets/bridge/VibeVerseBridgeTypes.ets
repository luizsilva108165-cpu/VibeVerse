/**
 * VibeVerse HarmonyOS Stage Model bridge contracts (ArkTS, HarmonyOS NEXT API 12+).
 * All nullable fields represent honestly unavailable hardware metrics; never fabricate values.
 */

export type HarmonyGeneration =
  | 'harmonyos-next'
  | 'harmonyos-legacy-aosp'
  | 'openharmony'
  | 'unknown';

export type HarmonyThermalLevel =
  | 'nominal'
  | 'light'
  | 'moderate'
  | 'severe'
  | 'critical'
  | 'unknown';

export type HarmonyRingerMode = 'normal' | 'vibrate' | 'silent' | 'unknown';

export type HarmonyDepthSensorKind = 'tof' | 'lidar' | 'truedepth' | 'none' | 'unknown';

export type HarmonyHapticStyle = 'light' | 'medium' | 'heavy' | 'selection' | 'success';

export interface HarmonySafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface HarmonyBridgeInfo {
  platform: 'harmonyos';
  bridgeVersion: string;
  generation: HarmonyGeneration;
  distributionOSName: string;
  distributionOSVersion: string;
  osFullName: string;
  sdkApiVersion: number | null;
  arkWebHybrid: boolean;
  nativeCameraEngineImplemented: boolean;
  modules: string[];
}

export interface HarmonyDeviceCapabilities {
  platform: 'harmonyos';
  generation: HarmonyGeneration;
  manufacturer: string;
  brand: string;
  model: string;
  hardware: string;
  socModel: string;
  osVersion: string;
  osFullName: string;
  distributionOSName: string;
  distributionOSVersion: string;
  sdkInt: number | null;
  supportedAbis: string[];
  cpuCores: number | null;
  totalMemoryMb: number | null;
  availableMemoryMb: number | null;
  memoryClassMb: number | null;
  isLowRamDevice: boolean;
  lowMemory: boolean;
  thermalStatus: HarmonyThermalLevel;
  thermalState: HarmonyThermalLevel;
  isPowerSaveMode: boolean;
  batteryLevelPct: number | null;
  batteryCharging: boolean | null;
  refreshRateHz: number | null;
  cameraCount: number | null;
  cameraHardwareLevel: string;
  hasDepthSensor: boolean;
  depthSensorKind: HarmonyDepthSensorKind;
  hardwareAvcEncoder: boolean;
  hardwareHevcEncoder: boolean;
  hardwareVp9Encoder: boolean;
  hardwareVp8Encoder: boolean;
  encoderNames: string[];
  encoderInspectionNote: string;
}

export interface HarmonyHardwareLayoutInfo {
  platform: 'harmonyos';
  manufacturer: string;
  brand: string;
  model: string;
  osVersion: string;
  sdkInt: number | null;
  orientation: 'portrait' | 'landscape';
  screenWidthPx: number;
  screenHeightPx: number;
  density: number;
  refreshRateHz: number | null;
  safeArea: HarmonySafeArea;
  hasDisplayCutout: boolean;
  exactButtonCoordsAvailable: boolean;
  ringerMode: HarmonyRingerMode;
  ringerDetectionSupported: boolean;
}

export interface HarmonyRingerModeResult {
  ringerMode: HarmonyRingerMode;
  supported: boolean;
  reason: string;
}

export interface HarmonyCameraControlResult {
  active: boolean;
  supported: boolean;
  reason: string;
}

export interface HarmonyHapticResult {
  triggered: boolean;
  supported: boolean;
  reason?: string;
}

export interface HarmonyFeatureSupport {
  cameraInterface: 'arkweb-hybrid';
  photoVideoCapture: 'arkweb-hybrid';
  webglFilters: 'arkweb-hybrid';
  beautyPro: 'arkweb-hybrid';
  faceTrackingSegmentation: 'arkweb-hybrid';
  aiEffects: 'shared-web';
  arEffects: 'arkweb-hybrid';
  mediaGallery: 'arkweb-hybrid';
  studioEditing: 'arkweb-hybrid';
  mediaImportExport: 'arkweb-hybrid';
  settings: 'shared-web';
  nativeCameraEngine: 'planned-next-phase';
  nativeMediaSave: 'planned-next-phase';
  nativeAvCodecProbing: 'planned-next-phase';
  volumeButtonZoom: 'unsupported-on-arkweb';
  ringerModeDetection: 'unavailable-without-authorized-api';
}
