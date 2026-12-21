import type {
  CameraHardwareProvider,
  DetectedCameraDevice,
  HardwareProviderStatus,
  OpenHardwareStreamOptions,
} from '../../types/hardware';

/**
 * Typed native Android CameraX bridge contract.
 * Web builds cannot invoke Android Jetpack CameraX directly, so this provider
 * honestly reports unavailability until packaged inside a native Android shell
 * implementing `window.__VIBEVERSE_NATIVE_CAMERAX__`.
 */
export interface NativeCameraXBridge {
  getAvailableCameras(): Promise<DetectedCameraDevice[]>;
  openCamera(options: OpenHardwareStreamOptions): Promise<boolean>;
  getSupportedVideoQualities(cameraId: string): Promise<Array<{ width: number; height: number; fps: number[] }>>;
  takeMaxResolutionPicture(cameraId: string): Promise<Blob>;
}

declare global {
  interface Window {
    __VIBEVERSE_NATIVE_CAMERAX__?: NativeCameraXBridge;
  }
}

export class AndroidCameraXProvider implements CameraHardwareProvider {
  readonly kind = 'android-camerax' as const;

  getStatus(): HardwareProviderStatus {
    const capPlugin =
      typeof window !== 'undefined'
        ? (window as unknown as {
            Capacitor?: { Plugins?: { VibeVerseCamera?: unknown } };
          }).Capacitor?.Plugins?.VibeVerseCamera
        : undefined;
    const hasBridge =
      typeof window !== 'undefined' &&
      Boolean(window.__VIBEVERSE_NATIVE_CAMERAX__ || capPlugin);
    return {
      kind: this.kind,
      available: hasBridge,
      reason: hasBridge
        ? undefined
        : 'Requer empacotamento nativo Android (Jetpack CameraX + Recorder). Indisponível no navegador.',
      supportsPhysicalMultiCamera: hasBridge,
      supportsSensorArrayMetadata: hasBridge,
      supportsNativeHighResStill: hasBridge,
      supportsNativeHighSpeedVideo: hasBridge,
    };
  }

  async enumerateCameras(): Promise<DetectedCameraDevice[]> {
    const bridge = typeof window !== 'undefined' ? window.__VIBEVERSE_NATIVE_CAMERAX__ : undefined;
    if (!bridge) return [];
    return await bridge.getAvailableCameras();
  }

  async openStream(): Promise<MediaStream> {
    throw new Error('AndroidCameraXProvider requer bridge nativo Android.');
  }

  async inspectActiveStream(): Promise<never> {
    throw new Error('AndroidCameraXProvider requer bridge nativo Android.');
  }

  selectBestRearCamera(devices: DetectedCameraDevice[]): DetectedCameraDevice | null {
    const rears = devices.filter((d) => d.facing === 'environment');
    if (rears.length === 0) return null;
    return [...rears].sort((a, b) => {
      const ap = a.maxPhotoOutput ? a.maxPhotoOutput.width * a.maxPhotoOutput.height : 0;
      const bp = b.maxPhotoOutput ? b.maxPhotoOutput.width * b.maxPhotoOutput.height : 0;
      return bp - ap;
    })[0];
  }

  stopStream(): void {
    // Native session lifecycle managed by Android bridge when present
  }
}

/**
 * Typed native Android Camera2 bridge contract for lower-level physical sensor IDs,
 * SENSOR_INFO_PIXEL_ARRAY_SIZE, logical multi-camera sub-cameras, and ConstrainedHighSpeed sessions.
 */
export interface NativeCamera2Bridge {
  getPhysicalCameraCharacteristics(): Promise<
    Array<{
      cameraId: string;
      physicalCameraIds?: string[];
      lensFacing: 'front' | 'back' | 'external';
      focalLengthsMm: number[];
      sensorInfoPixelArraySize: { width: number; height: number };
      stillOutputSizes: Array<{ width: number; height: number }>;
      videoFpsRanges: Array<{ min: number; max: number }>;
    }>
  >;
}

declare global {
  interface Window {
    __VIBEVERSE_NATIVE_CAMERA2__?: NativeCamera2Bridge;
  }
}

export class AndroidCamera2Provider implements CameraHardwareProvider {
  readonly kind = 'android-camera2' as const;

  getStatus(): HardwareProviderStatus {
    const hasBridge = typeof window !== 'undefined' && Boolean(window.__VIBEVERSE_NATIVE_CAMERA2__);
    return {
      kind: this.kind,
      available: hasBridge,
      reason: hasBridge
        ? undefined
        : 'Requer API nativa Android Camera2 (SENSOR_INFO_PIXEL_ARRAY_SIZE e sessões high-speed). Indisponível na web.',
      supportsPhysicalMultiCamera: hasBridge,
      supportsSensorArrayMetadata: hasBridge,
      supportsNativeHighResStill: hasBridge,
      supportsNativeHighSpeedVideo: hasBridge,
    };
  }

  async enumerateCameras(): Promise<DetectedCameraDevice[]> {
    const bridge = typeof window !== 'undefined' ? window.__VIBEVERSE_NATIVE_CAMERA2__ : undefined;
    if (!bridge) return [];
    const chars = await bridge.getPhysicalCameraCharacteristics();
    return chars.map((c, idx) => {
      const maxStill = [...c.stillOutputSizes].sort(
        (a, b) => b.width * b.height - a.width * a.height
      )[0];
      const maxFps = c.videoFpsRanges.reduce((acc, r) => Math.max(acc, r.max), 30);
      const mp = maxStill
        ? Math.round(((maxStill.width * maxStill.height) / 1_000_000) * 10) / 10
        : undefined;
      return {
        deviceId: c.cameraId,
        groupId: c.cameraId,
        label: `Camera2 #${c.cameraId}`,
        facing: c.lensFacing === 'front' ? 'user' : c.lensFacing === 'back' ? 'environment' : 'unknown',
        role: c.lensFacing === 'front' ? 'front' : 'rear-generic',
        compactBadge: c.lensFacing === 'front' ? 'F' : `T${idx + 1}`,
        displayName: c.lensFacing === 'front' ? 'Câmera frontal' : `Traseira ${idx + 1}`,
        isIndependentDevice: true,
        sensorArraySize: c.sensorInfoPixelArraySize,
        maxPhotoOutput: maxStill
          ? {
              width: maxStill.width,
              height: maxStill.height,
              verifiedPhotoSource: true,
              verifiedMegapixels: mp,
            }
          : undefined,
        maxFrameRate: maxFps,
        supportsImageCaptureStill: true,
      };
    });
  }

  async openStream(): Promise<MediaStream> {
    throw new Error('AndroidCamera2Provider requer bridge nativo Android.');
  }

  async inspectActiveStream(): Promise<never> {
    throw new Error('AndroidCamera2Provider requer bridge nativo Android.');
  }

  selectBestRearCamera(devices: DetectedCameraDevice[]): DetectedCameraDevice | null {
    const rears = devices.filter((d) => d.facing === 'environment');
    if (rears.length === 0) return null;
    return [...rears].sort((a, b) => {
      const ap = a.maxPhotoOutput
        ? a.maxPhotoOutput.width * a.maxPhotoOutput.height
        : a.sensorArraySize
          ? a.sensorArraySize.width * a.sensorArraySize.height
          : 0;
      const bp = b.maxPhotoOutput
        ? b.maxPhotoOutput.width * b.maxPhotoOutput.height
        : b.sensorArraySize
          ? b.sensorArraySize.width * b.sensorArraySize.height
          : 0;
      return bp - ap;
    })[0];
  }

  stopStream(): void {
    // Native Camera2 session lifecycle managed by Android bridge when present
  }
}
