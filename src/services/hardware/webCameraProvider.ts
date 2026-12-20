import type {
  ActualStreamReport,
  CameraHardwareProvider,
  CameraLensRole,
  DetectedCameraDevice,
  HardwareProviderStatus,
  OpenHardwareStreamOptions,
  PhotoResolutionTier,
} from '../../types/hardware';
import type { CameraFacing } from '../cameraService';

interface ImageCaptureLike {
  getPhotoCapabilities(): Promise<{
    imageWidth?: { min: number; max: number; step?: number };
    imageHeight?: { min: number; max: number; step?: number };
  }>;
  takePhoto(settings?: { imageWidth?: number; imageHeight?: number }): Promise<Blob>;
}

function getImageCaptureConstructor():
  | (new (track: MediaStreamTrack) => ImageCaptureLike)
  | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { ImageCapture?: new (track: MediaStreamTrack) => ImageCaptureLike })
    .ImageCapture;
  return typeof ctor === 'function' ? ctor : null;
}

/**
 * Classifies camera facing and role ONLY when reliable label patterns are exposed
 * by the browser after permission is granted. Never invents focal lengths or MP counts.
 */
function classifyDeviceFromLabel(label: string): {
  facing: CameraFacing | 'unknown';
  role: CameraLensRole;
  focalEquivalent?: number;
} {
  const lower = label.toLowerCase();

  const isFront = /\b(front|user|selfie|facetime|truedepth|frontal)\b/.test(lower);
  const isBack = /\b(back|rear|environment|traseir[ao]|world|main)\b/.test(lower);
  const facing: CameraFacing | 'unknown' = isFront ? 'user' : isBack ? 'environment' : 'unknown';

  if (isFront) return { facing: 'user', role: 'front' };
  if (/ultra[\s-]?wide|0\.5x|0\.6x|super[\s-]?wide|grande[\s-]?angular/.test(lower)) {
    return { facing: 'environment', role: 'ultra-wide', focalEquivalent: 0.5 };
  }
  if (/telephoto|tele\b|periscope|zoom/.test(lower)) {
    return { facing: 'environment', role: 'telephoto' };
  }
  if (/macro/.test(lower)) {
    return { facing: 'environment', role: 'macro' };
  }
  if (isBack && /(wide|camera2\s*0|main|principal|0\b)/.test(lower)) {
    return { facing: 'environment', role: 'main', focalEquivalent: 1 };
  }
  if (isBack) {
    return { facing: 'environment', role: 'rear-generic' };
  }
  return { facing: 'unknown', role: 'rear-generic' };
}

export class WebCameraProvider implements CameraHardwareProvider {
  readonly kind = 'web' as const;

  getStatus(): HardwareProviderStatus {
    const supported =
      typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
    return {
      kind: this.kind,
      available: supported,
      reason: supported ? undefined : 'API MediaDevices.getUserMedia indisponível neste navegador.',
      supportsPhysicalMultiCamera: true, // Best-effort via enumerateDevices() when exposed by browser
      supportsSensorArrayMetadata: false, // Browsers never expose SENSOR_INFO_PIXEL_ARRAY_SIZE
      supportsNativeHighResStill: Boolean(getImageCaptureConstructor()),
      supportsNativeHighSpeedVideo: false, // MediaRecorder / canvas pipeline cannot guarantee 120 FPS
    };
  }

  async enumerateCameras(): Promise<DetectedCameraDevice[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const raw = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = raw.filter((d) => d.kind === 'videoinput');

      let rearIndex = 0;
      let frontIndex = 0;

      return videoInputs.map((d) => {
        const { facing, role, focalEquivalent } = classifyDeviceFromLabel(d.label || '');
        let displayName = 'Câmera';
        let compactBadge = '1x';

        if (facing === 'user') {
          frontIndex += 1;
          displayName = frontIndex > 1 ? `Frontal ${frontIndex}` : 'Câmera frontal';
          compactBadge = frontIndex > 1 ? `F${frontIndex}` : 'F';
        } else if (role === 'ultra-wide') {
          rearIndex += 1;
          displayName = 'Ultra-wide';
          compactBadge = '0.5x';
        } else if (role === 'telephoto') {
          rearIndex += 1;
          displayName = 'Teleobjetiva';
          compactBadge = 'Tele';
        } else if (role === 'macro') {
          rearIndex += 1;
          displayName = 'Macro';
          compactBadge = 'Macro';
        } else if (role === 'main') {
          rearIndex += 1;
          displayName = 'Câmera traseira principal';
          compactBadge = '1x';
        } else if (facing === 'environment') {
          rearIndex += 1;
          displayName = rearIndex === 1 ? 'Câmera traseira 1' : `Câmera traseira ${rearIndex}`;
          compactBadge = rearIndex === 1 ? '1x' : `T${rearIndex}`;
        } else {
          rearIndex += 1;
          displayName = d.label ? d.label : `Câmera ${rearIndex}`;
          compactBadge = `C${rearIndex}`;
        }

        return {
          deviceId: d.deviceId,
          groupId: d.groupId,
          label: d.label || displayName,
          facing,
          role,
          compactBadge,
          displayName,
          focalEquivalent,
          isIndependentDevice: Boolean(d.deviceId),
          supportsImageCaptureStill: Boolean(getImageCaptureConstructor()),
        };
      });
    } catch {
      return [];
    }
  }

  async openStream(options: OpenHardwareStreamOptions): Promise<MediaStream> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('O acesso à câmera não é suportado neste navegador.');
    }

    const baseVideo: MediaTrackConstraints = {
      width: { ideal: options.preferredWidth },
      height: { ideal: options.preferredHeight },
      frameRate: { ideal: options.preferredFps },
    };

    // Attempt exact deviceId first when explicitly chosen
    if (options.deviceId) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            ...baseVideo,
            deviceId: options.exactDeviceId
              ? { exact: options.deviceId }
              : { ideal: options.deviceId },
          },
          audio: false,
        });
      } catch {
        // Fallback gracefully to ideal facingMode without failing camera startup
        if (options.exactDeviceId) {
          try {
            return await navigator.mediaDevices.getUserMedia({
              video: {
                deviceId: { exact: options.deviceId },
                width: { ideal: Math.min(options.preferredWidth, 1920) },
                height: { ideal: Math.min(options.preferredHeight, 1080) },
              },
              audio: false,
            });
          } catch {
            // Final fallback to facingMode below
          }
        }
      }
    }

    // Attempt requested facingMode + preferred quality
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          ...baseVideo,
          facingMode: { ideal: options.facing },
        },
        audio: false,
      });
    } catch {
      // Safe fallback to browser default constraints
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: options.facing } },
        audio: false,
      });
    }
  }

  async inspectActiveStream(
    stream: MediaStream,
    devices: DetectedCameraDevice[]
  ): Promise<ActualStreamReport> {
    const track = stream.getVideoTracks()[0];
    const settings = (track?.getSettings?.() || {}) as MediaTrackSettings & {
      facingMode?: string;
      deviceId?: string;
    };
    const caps = (track?.getCapabilities?.() || {}) as MediaTrackCapabilities & {
      torch?: boolean;
      zoom?: { min: number; max: number; step?: number };
      width?: { min?: number; max?: number };
      height?: { min?: number; max?: number };
      frameRate?: { min?: number; max?: number };
      exposureCompensation?: { min: number; max: number };
      focusMode?: string[];
    };

    const actualDeviceId = settings.deviceId || null;
    const matchedDevice = devices.find((d) => d.deviceId && d.deviceId === actualDeviceId);

    const width = settings.width || 0;
    const height = settings.height || 0;
    const frameRate = Math.round(settings.frameRate || 30);

    const maxReportedWidth = Math.max(width, caps.width?.max || 0);
    const maxReportedHeight = Math.max(height, caps.height?.max || 0);
    const maxReportedFps = Math.max(frameRate, Math.round(caps.frameRate?.max || 30));

    let photoCapabilities: ActualStreamReport['photoCapabilities'];
    const ImageCaptureCtor = getImageCaptureConstructor();
    if (track && ImageCaptureCtor) {
      try {
        const ic = new ImageCaptureCtor(track);
        photoCapabilities = await ic.getPhotoCapabilities();
      } catch {
        // ImageCapture exists on browser but driver refused photoCapabilities query
        photoCapabilities = undefined;
      }
    }

    const facing: CameraFacing | 'unknown' =
      settings.facingMode === 'user'
        ? 'user'
        : settings.facingMode === 'environment'
          ? 'environment'
          : matchedDevice?.facing || 'unknown';

    return {
      deviceId: actualDeviceId,
      label: track?.label || matchedDevice?.displayName || 'Câmera',
      facing,
      width,
      height,
      frameRate,
      zoomMin: caps.zoom?.min || 1,
      zoomMax: caps.zoom?.max ? Math.min(caps.zoom.max, 8) : 3,
      zoomStep: caps.zoom?.step || 0.1,
      supportsZoom: Boolean(caps.zoom && caps.zoom.max > caps.zoom.min),
      supportsTorch: Boolean(caps.torch),
      supportsFocusMode: Boolean(
        Array.isArray(caps.focusMode) &&
          (caps.focusMode.includes('single-shot') || caps.focusMode.includes('manual'))
      ),
      supportsExposureCompensation: Boolean(
        caps.exposureCompensation && caps.exposureCompensation.max > caps.exposureCompensation.min
      ),
      minExposure: caps.exposureCompensation?.min ?? -2,
      maxExposure: caps.exposureCompensation?.max ?? 2,
      maxReportedWidth,
      maxReportedHeight,
      maxReportedFps,
      photoCapabilities,
    };
  }

  async tryCaptureHighResPhoto(
    stream: MediaStream,
    targetTier: PhotoResolutionTier
  ): Promise<Blob | null> {
    const track = stream.getVideoTracks()[0];
    const ImageCaptureCtor = getImageCaptureConstructor();
    if (!track || !ImageCaptureCtor) return null;

    try {
      const ic = new ImageCaptureCtor(track);
      const pc = await ic.getPhotoCapabilities();
      const maxW = pc.imageWidth?.max;
      const maxH = pc.imageHeight?.max;
      if (!maxW || !maxH) return null;

      if (targetTier === 'max') {
        return await ic.takePhoto({ imageWidth: maxW, imageHeight: maxH });
      }
      if (targetTier === 'high') {
        const hw = Math.round(Math.min(maxW, Math.max(pc.imageWidth?.min || maxW, maxW * 0.72)));
        const hh = Math.round(Math.min(maxH, Math.max(pc.imageHeight?.min || maxH, maxH * 0.72)));
        return await ic.takePhoto({ imageWidth: hw, imageHeight: hh });
      }
      return await ic.takePhoto();
    } catch {
      return null;
    }
  }

  /**
   * Picks the best rear camera using ONLY genuine exposed photo output resolution
   * (never guessing megapixels from video resolution). If devices don't expose
   * photo sizes beforehand, prefers `main` role before generic rear entries.
   */
  selectBestRearCamera(devices: DetectedCameraDevice[]): DetectedCameraDevice | null {
    const rears = devices.filter((d) => d.facing === 'environment');
    if (rears.length === 0) return null;

    const scored = [...rears].sort((a, b) => {
      const aPhoto = a.maxPhotoOutput ? a.maxPhotoOutput.width * a.maxPhotoOutput.height : 0;
      const bPhoto = b.maxPhotoOutput ? b.maxPhotoOutput.width * b.maxPhotoOutput.height : 0;
      if (aPhoto !== bPhoto) return bPhoto - aPhoto;

      const roleWeight = (role: CameraLensRole): number => {
        if (role === 'main') return 3;
        if (role === 'rear-generic') return 2;
        if (role === 'telephoto') return 1;
        return 0;
      };
      return roleWeight(b.role) - roleWeight(a.role);
    });

    return scored[0];
  }

  async applyConstraints(
    stream: MediaStream,
    constraints: MediaTrackConstraints
  ): Promise<boolean> {
    const track = stream.getVideoTracks()[0];
    if (!track || typeof track.applyConstraints !== 'function') return false;
    try {
      await track.applyConstraints(constraints);
      return true;
    } catch {
      return false;
    }
  }

  stopStream(stream: MediaStream | null): void {
    if (!stream) return;
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
}
