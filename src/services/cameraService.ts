export type CameraFacing = 'user' | 'environment';

export interface CameraCapabilities {
  hasMultipleCameras: boolean;
  supportsTorch: boolean;
  supportsZoom: boolean;
  minZoom: number;
  maxZoom: number;
  stepZoom: number;
  maxFrameRate: number;
  supportsHighFrameRate: boolean;
  supportsExposureCompensation: boolean;
  minExposure: number;
  maxExposure: number;
  supportsFocusMode: boolean;
}

export interface CameraErrorInfo {
  code: 'permission-denied' | 'not-found' | 'in-use' | 'unsupported' | 'unknown';
  title: string;
  message: string;
}

export async function queryCameraPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    return status.state;
  } catch {
    return 'unknown';
  }
}

export function mapCameraError(err: unknown): CameraErrorInfo {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      code: 'unsupported',
      title: 'Câmera indisponível neste navegador',
      message:
        'Este ambiente não oferece suporte ao acesso direto à câmera. Abra em HTTPS ou importe fotos e vídeos no Estúdio.',
    };
  }

  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'permission-denied',
      title: 'Permissão de câmera bloqueada',
      message:
        'Autorize o acesso à câmera nas configurações do navegador e toque em Tentar novamente.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'not-found',
      title: 'Nenhuma câmera encontrada',
      message:
        'Nenhum dispositivo de câmera foi detectado. Conecte uma câmera ou edite imagens diretamente no Estúdio.',
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'in-use',
      title: 'Câmera em uso',
      message:
        'Outro aplicativo ou aba do navegador pode estar utilizando a câmera agora. Feche-o e tente novamente.',
    };
  }
  return {
    code: 'unknown',
    title: 'Não foi possível iniciar a câmera',
    message:
      err instanceof Error
        ? err.message
        : 'Ocorreu um erro inesperado ao conectar ao dispositivo de câmera.',
  };
}

export async function listVideoDevices(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  } catch {
    return [];
  }
}

export async function openCameraStream(options: {
  facingMode: CameraFacing;
  resolution: '720p' | '1080p';
}): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('O acesso à câmera não é suportado neste navegador.');
  }

  const idealWidth = options.resolution === '1080p' ? 1920 : 1280;
  const idealHeight = options.resolution === '1080p' ? 1080 : 720;

  return await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: options.facingMode },
      width: { ideal: idealWidth },
      height: { ideal: idealHeight },
    },
    audio: false, // Microphone is requested separately only when recording video
  });
}

export async function requestMicrophoneTrack(): Promise<MediaStreamTrack | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return null;
  }
  try {
    const audioStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    return audioStream.getAudioTracks()[0] || null;
  } catch {
    return null;
  }
}

export async function inspectStreamCapabilities(
  stream: MediaStream
): Promise<CameraCapabilities> {
  const devices = await listVideoDevices();
  const track = stream.getVideoTracks()[0];
  let supportsTorch = false;
  let supportsZoom = false;
  let minZoom = 1;
  let maxZoom = 3;
  let stepZoom = 0.1;

  let maxFrameRate = 30;
  let supportsExposureCompensation = false;
  let minExposure = -2;
  let maxExposure = 2;
  let supportsFocusMode = false;

  if (track && typeof track.getCapabilities === 'function') {
    const caps = track.getCapabilities() as MediaTrackCapabilities & {
      torch?: boolean;
      zoom?: { min: number; max: number; step?: number };
      frameRate?: { min?: number; max?: number };
      exposureCompensation?: { min: number; max: number };
      focusMode?: string[];
    };
    supportsTorch = Boolean(caps.torch);
    if (caps.zoom && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
      supportsZoom = true;
      minZoom = caps.zoom.min || 1;
      maxZoom = Math.min(caps.zoom.max, 5);
      stepZoom = caps.zoom.step || 0.1;
    }
    if (caps.frameRate && typeof caps.frameRate.max === 'number') {
      maxFrameRate = Math.round(caps.frameRate.max);
    }
    if (caps.exposureCompensation && caps.exposureCompensation.max > caps.exposureCompensation.min) {
      supportsExposureCompensation = true;
      minExposure = caps.exposureCompensation.min;
      maxExposure = caps.exposureCompensation.max;
    }
    if (Array.isArray(caps.focusMode) && caps.focusMode.length > 0) {
      supportsFocusMode = caps.focusMode.includes('single-shot') || caps.focusMode.includes('manual');
    }
  }

  return {
    hasMultipleCameras: devices.length > 1,
    supportsTorch,
    supportsZoom,
    minZoom,
    maxZoom,
    stepZoom,
    maxFrameRate,
    supportsHighFrameRate: maxFrameRate >= 55,
    supportsExposureCompensation,
    minExposure,
    maxExposure,
    supportsFocusMode,
  };
}

export async function tryApplyFocusPoint(
  stream: MediaStream | null,
  nx: number,
  ny: number
): Promise<boolean> {
  const track = stream?.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return false;
  try {
    await track.applyConstraints({
      advanced: [
        {
          focusMode: 'single-shot',
          pointsOfInterest: [{ x: Math.max(0, Math.min(1, nx)), y: Math.max(0, Math.min(1, ny)) }],
        } as unknown as MediaTrackConstraintSet,
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function tryApplyExposure(
  stream: MediaStream | null,
  ev: number
): Promise<boolean> {
  const track = stream?.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return false;
  try {
    await track.applyConstraints({
      advanced: [{ exposureCompensation: ev } as unknown as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

export async function setTorchEnabled(
  stream: MediaStream | null,
  enabled: boolean
): Promise<boolean> {
  const track = stream?.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return false;
  try {
    await track.applyConstraints({
      advanced: [{ torch: enabled } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

export async function setHardwareZoom(
  stream: MediaStream | null,
  zoom: number
): Promise<boolean> {
  const track = stream?.getVideoTracks()[0];
  if (!track || typeof track.applyConstraints !== 'function') return false;
  try {
    await track.applyConstraints({
      advanced: [{ zoom } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}
