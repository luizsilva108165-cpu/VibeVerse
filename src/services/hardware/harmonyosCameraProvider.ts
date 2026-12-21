import type {
  CameraHardwareProvider,
  DetectedCameraDevice,
  HardwareProviderStatus,
  OpenHardwareStreamOptions,
} from '../../types/hardware';

/**
 * Typed native HarmonyOS CameraKit + AVCodecKit bridge contract for the next phase
 * (Unified Native Camera Engine across Android, iOS, and HarmonyOS).
 *
 * This foundation phase intentionally reports unavailability until the native
 * ArkTS CameraKit capture plugin is implemented and registered on
 * `window.__VIBEVERSE_NATIVE_HARMONY_CAMERAKIT__`.
 */
export interface NativeHarmonyCameraKitBridge {
  getAvailableCameras(): Promise<DetectedCameraDevice[]>;
  openCamera(options: OpenHardwareStreamOptions): Promise<boolean>;
  getSupportedVideoProfiles(
    cameraId: string
  ): Promise<Array<{ width: number; height: number; fps: number[]; supportsHDR: boolean }>>;
  capturePhoto(cameraId: string): Promise<Blob>;
}

declare global {
  interface Window {
    __VIBEVERSE_NATIVE_HARMONY_CAMERAKIT__?: NativeHarmonyCameraKitBridge;
  }
}

export class HarmonyOSCameraProvider implements CameraHardwareProvider {
  readonly kind = 'harmonyos-camerakit' as const;

  getStatus(): HardwareProviderStatus {
    const arkBridge =
      typeof window !== 'undefined' ? window.VibeVerseHarmonyCameraBridge : undefined;
    const hasBridge =
      typeof window !== 'undefined' &&
      Boolean(window.__VIBEVERSE_NATIVE_HARMONY_CAMERAKIT__ || arkBridge);
    return {
      kind: this.kind,
      available: hasBridge,
      reason: hasBridge
        ? undefined
        : 'Requer empacotamento nativo HarmonyOS NEXT (ArkTS CameraKit). Indisponível no navegador.',
      supportsPhysicalMultiCamera: hasBridge,
      supportsSensorArrayMetadata: hasBridge,
      supportsNativeHighResStill: hasBridge,
      supportsNativeHighSpeedVideo: hasBridge,
    };
  }

  async enumerateCameras(): Promise<DetectedCameraDevice[]> {
    const bridge =
      typeof window !== 'undefined' ? window.__VIBEVERSE_NATIVE_HARMONY_CAMERAKIT__ : undefined;
    if (!bridge) return [];
    return await bridge.getAvailableCameras();
  }

  async openStream(): Promise<MediaStream> {
    throw new Error('HarmonyOSCameraProvider requer bridge nativo ArkTS CameraKit (próxima fase).');
  }

  async inspectActiveStream(): Promise<never> {
    throw new Error('HarmonyOSCameraProvider requer bridge nativo ArkTS CameraKit (próxima fase).');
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
    // Native CameraKit session lifecycle will be managed by ArkTS plugin in the next phase
  }
}
