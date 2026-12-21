import type {
  CameraHardwareProvider,
  DetectedCameraDevice,
  HardwareProviderStatus,
  OpenHardwareStreamOptions,
} from '../../types/hardware';

/**
 * Typed native Apple AVFoundation bridge contract for Stage 2.
 * Stage 1 honestly reports unavailability until the native Swift AVFoundation
 * capture plugin is implemented and registered inside the Xcode project.
 */
export interface NativeAVFoundationBridge {
  getAvailableCameras(): Promise<DetectedCameraDevice[]>;
  openCamera(options: OpenHardwareStreamOptions): Promise<boolean>;
  getSupportedVideoFormats(
    deviceUniqueId: string
  ): Promise<Array<{ width: number; height: number; fps: number[]; supportsHDR: boolean }>>;
  capturePhoto(deviceUniqueId: string): Promise<Blob>;
}

declare global {
  interface Window {
    __VIBEVERSE_NATIVE_AVFOUNDATION__?: NativeAVFoundationBridge;
  }
}

export class IOSAVFoundationProvider implements CameraHardwareProvider {
  readonly kind = 'ios-avfoundation' as const;

  getStatus(): HardwareProviderStatus {
    const capPlugin =
      typeof window !== 'undefined'
        ? (window as unknown as {
            Capacitor?: { Plugins?: { VibeVerseCamera?: unknown } };
          }).Capacitor?.Plugins?.VibeVerseCamera
        : undefined;
    const hasBridge =
      typeof window !== 'undefined' &&
      Boolean(window.__VIBEVERSE_NATIVE_AVFOUNDATION__ || capPlugin);
    return {
      kind: this.kind,
      available: hasBridge,
      reason: hasBridge
        ? undefined
        : 'Requer empacotamento nativo iOS (Swift AVFoundation). Indisponível no navegador.',
      supportsPhysicalMultiCamera: hasBridge,
      supportsSensorArrayMetadata: hasBridge,
      supportsNativeHighResStill: hasBridge,
      supportsNativeHighSpeedVideo: hasBridge,
    };
  }

  async enumerateCameras(): Promise<DetectedCameraDevice[]> {
    const bridge =
      typeof window !== 'undefined' ? window.__VIBEVERSE_NATIVE_AVFOUNDATION__ : undefined;
    if (!bridge) return [];
    return await bridge.getAvailableCameras();
  }

  async openStream(): Promise<MediaStream> {
    throw new Error('IOSAVFoundationProvider requer bridge nativo iOS (Etapa 2).');
  }

  async inspectActiveStream(): Promise<never> {
    throw new Error('IOSAVFoundationProvider requer bridge nativo iOS (Etapa 2).');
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
    // Native AVFoundation session lifecycle will be managed by Swift plugin in Stage 2
  }
}
