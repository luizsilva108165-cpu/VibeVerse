import type { CameraFacing } from '../services/cameraService';

export type CameraLensRole =
  | 'main'
  | 'ultra-wide'
  | 'telephoto'
  | 'macro'
  | 'front'
  | 'rear-generic';

export type VideoResolutionPresetId =
  | 'auto'
  | 'hd'
  | 'fhd'
  | 'qhd'
  | 'uhd'
  | 'dci4k'
  | '8k';

export type VideoFrameRateOption = 30 | 60 | 120;

export type PhotoResolutionTier = 'standard' | 'high' | 'max';

export interface VideoResolutionSpec {
  id: Exclude<VideoResolutionPresetId, 'auto'>;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  recommendedBitrateMbps: Record<VideoFrameRateOption, number>;
  onlyWhenSupported?: boolean;
}

export interface ResolutionDimension {
  width: number;
  height: number;
  /** True only when sourced from native sensor array metadata or verified ImageCapture photoCapabilities */
  verifiedPhotoSource: boolean;
  /** Exact megapixels calculated strictly from verified photo/sensor dimensions (never video) */
  verifiedMegapixels?: number;
}

export interface DetectedCameraDevice {
  deviceId: string;
  groupId: string;
  label: string;
  facing: CameraFacing | 'unknown';
  role: CameraLensRole;
  /** Short badge shown on compact lens selector (e.g. "0.5x", "1x", "2x", "T1") */
  compactBadge: string;
  /** Human-readable name without fabricating megapixel counts */
  displayName: string;
  /** Physical focal length or zoom equivalent only when reliably exposed */
  focalEquivalent?: number;
  /** True only when confirmed as an independent camera device input */
  isIndependentDevice: boolean;
  /** Max sensor pixel array size (native Android Camera2 only) */
  sensorArraySize?: { width: number; height: number };
  /** Max still photo output dimensions exposed by platform APIs */
  maxPhotoOutput?: ResolutionDimension;
  /** Max video stream constraint dimensions reported by browser/platform */
  maxVideoSize?: { width: number; height: number };
  /** Max frame rate exposed by track/device capabilities */
  maxFrameRate?: number;
  /** Supported ImageCapture still path available on this browser/device */
  supportsImageCaptureStill?: boolean;
}

export interface VideoQualityCombo {
  resolutionId: Exclude<VideoResolutionPresetId, 'auto'>;
  fps: VideoFrameRateOption;
  width: number;
  height: number;
  supported: boolean;
  reason?: string;
  mimeType?: string;
  bitrateBps?: number;
}

export interface VideoCapabilityMatrix {
  cameraDeviceId: string | null;
  activeWidth: number;
  activeHeight: number;
  maxReportedWidth: number;
  maxReportedHeight: number;
  maxReportedFps: number;
  encoderSupportsVp9: boolean;
  encoderSupportsH264: boolean;
  resolutions: Array<{
    spec: VideoResolutionSpec;
    supported: boolean;
    reason?: string;
    availableFps: VideoFrameRateOption[];
  }>;
  combinations: VideoQualityCombo[];
  recommended: {
    resolutionId: Exclude<VideoResolutionPresetId, 'auto'>;
    fps: VideoFrameRateOption;
  };
}

export interface PhotoCapabilityInfo {
  tiers: Array<{
    id: PhotoResolutionTier;
    label: string;
    width?: number;
    height?: number;
    verifiedMegapixels?: number;
    supported: boolean;
    note: string;
  }>;
  sensorPixelArray?: { width: number; height: number };
  maxSupportedPhotoOutput?: { width: number; height: number };
  usesImageCaptureApi: boolean;
  honestWebLimitationNote?: string;
}

export type CameraProviderKind =
  | 'web'
  | 'android-camerax'
  | 'android-camera2'
  | 'ios-avfoundation'
  | 'harmonyos-camerakit';

export interface HardwareProviderStatus {
  kind: CameraProviderKind;
  available: boolean;
  reason?: string;
  supportsPhysicalMultiCamera: boolean;
  supportsSensorArrayMetadata: boolean;
  supportsNativeHighResStill: boolean;
  supportsNativeHighSpeedVideo: boolean;
}

export interface OpenHardwareStreamOptions {
  facing: CameraFacing;
  deviceId?: string | null;
  preferredWidth: number;
  preferredHeight: number;
  preferredFps: number;
  exactDeviceId?: boolean;
}

export interface ActualStreamReport {
  deviceId: string | null;
  label: string;
  facing: CameraFacing | 'unknown';
  width: number;
  height: number;
  frameRate: number;
  zoomMin: number;
  zoomMax: number;
  zoomStep: number;
  supportsZoom: boolean;
  supportsTorch: boolean;
  supportsFocusMode: boolean;
  supportsExposureCompensation: boolean;
  minExposure: number;
  maxExposure: number;
  maxReportedWidth: number;
  maxReportedHeight: number;
  maxReportedFps: number;
  photoCapabilities?: {
    imageWidth?: { min: number; max: number; step?: number };
    imageHeight?: { min: number; max: number; step?: number };
  };
}

export interface CameraHardwareProvider {
  readonly kind: CameraProviderKind;
  getStatus(): HardwareProviderStatus;
  enumerateCameras(): Promise<DetectedCameraDevice[]>;
  openStream(options: OpenHardwareStreamOptions): Promise<MediaStream>;
  inspectActiveStream(stream: MediaStream, devices: DetectedCameraDevice[]): Promise<ActualStreamReport>;
  tryCaptureHighResPhoto?(stream: MediaStream, targetTier: PhotoResolutionTier): Promise<Blob | null>;
  selectBestRearCamera(devices: DetectedCameraDevice[]): DetectedCameraDevice | null;
  applyConstraints?(stream: MediaStream, constraints: MediaTrackConstraints): Promise<boolean>;
  stopStream(stream: MediaStream | null): void;
}
