import type {
  ActualStreamReport,
  DetectedCameraDevice,
  PhotoCapabilityInfo,
  VideoCapabilityMatrix,
  VideoFrameRateOption,
  VideoQualityCombo,
  VideoResolutionPresetId,
  VideoResolutionSpec,
} from '../../types/hardware';
import { WebCameraProvider } from './webCameraProvider';
import { AndroidCamera2Provider, AndroidCameraXProvider } from './androidCameraProviders';
import { HarmonyOSCameraProvider } from './harmonyosCameraProvider';

export const VIDEO_RESOLUTION_SPECS: VideoResolutionSpec[] = [
  {
    id: 'hd',
    label: 'HD',
    shortLabel: 'HD',
    width: 1280,
    height: 720,
    recommendedBitrateMbps: { 30: 6, 60: 10, 120: 18 },
  },
  {
    id: 'fhd',
    label: 'FHD',
    shortLabel: 'FHD',
    width: 1920,
    height: 1080,
    recommendedBitrateMbps: { 30: 12, 60: 20, 120: 36 },
  },
  {
    id: 'qhd',
    label: '2K / QHD',
    shortLabel: '2K',
    width: 2560,
    height: 1440,
    recommendedBitrateMbps: { 30: 22, 60: 34, 120: 52 },
  },
  {
    id: 'uhd',
    label: 'UHD / 4K',
    shortLabel: 'UHD',
    width: 3840,
    height: 2160,
    recommendedBitrateMbps: { 30: 40, 60: 60, 120: 95 },
  },
  {
    id: 'dci4k',
    label: 'DCI 4K',
    shortLabel: 'DCI 4K',
    width: 4096,
    height: 2160,
    recommendedBitrateMbps: { 30: 45, 60: 68, 120: 105 },
    onlyWhenSupported: true,
  },
  {
    id: '8k',
    label: '8K',
    shortLabel: '8K',
    width: 7680,
    height: 4320,
    recommendedBitrateMbps: { 30: 85, 60: 120, 120: 160 },
    onlyWhenSupported: true,
  },
];

export const VIDEO_FPS_OPTIONS: VideoFrameRateOption[] = [30, 60, 120];

export const webCameraProvider = new WebCameraProvider();
export const androidCameraXProvider = new AndroidCameraXProvider();
export const androidCamera2Provider = new AndroidCamera2Provider();
export const harmonyosCameraProvider = new HarmonyOSCameraProvider();

export function getResolutionSpecById(
  id: Exclude<VideoResolutionPresetId, 'auto'>
): VideoResolutionSpec {
  return VIDEO_RESOLUTION_SPECS.find((s) => s.id === id) || VIDEO_RESOLUTION_SPECS[1];
}

export function probeSupportedVideoCodecs(preferHardwareH264?: boolean): {
  vp9: boolean;
  h264: boolean;
  preferredMime: string;
} {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { vp9: false, h264: false, preferredMime: 'video/webm' };
  }
  const h264Mp4 =
    MediaRecorder.isTypeSupported('video/mp4;codecs=avc1,mp4a.40.2') ||
    MediaRecorder.isTypeSupported('video/mp4;codecs=avc1');
  const h264Webm =
    MediaRecorder.isTypeSupported('video/webm;codecs=h264,opus') ||
    MediaRecorder.isTypeSupported('video/webm;codecs=h264');
  const vp9 = MediaRecorder.isTypeSupported('video/webm;codecs=vp9');
  const vp8 = MediaRecorder.isTypeSupported('video/webm;codecs=vp8');

  const isLikelyMobile =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|HarmonyOS|OpenHarmony|ArkWeb/i.test(navigator.userAgent);
  const useH264First = preferHardwareH264 ?? isLikelyMobile;

  let preferredMime = 'video/webm';
  if (useH264First) {
    if (MediaRecorder.isTypeSupported('video/mp4;codecs=avc1,mp4a.40.2')) {
      preferredMime = 'video/mp4;codecs=avc1,mp4a.40.2';
    } else if (h264Mp4) preferredMime = 'video/mp4;codecs=avc1';
    else if (h264Webm) preferredMime = 'video/webm;codecs=h264';
    else if (vp8) preferredMime = 'video/webm;codecs=vp8';
    else if (vp9) preferredMime = 'video/webm;codecs=vp9';
  } else {
    if (vp9) preferredMime = 'video/webm;codecs=vp9';
    else if (h264Mp4) preferredMime = 'video/mp4;codecs=avc1';
    else if (h264Webm) preferredMime = 'video/webm;codecs=h264';
    else if (vp8) preferredMime = 'video/webm;codecs=vp8';
  }

  return {
    vp9,
    h264: h264Mp4 || h264Webm,
    preferredMime,
  };
}

/**
 * Computes the genuine intersection between:
 * 1) Active camera hardware max width/height & frame rate
 * 2) Browser MediaRecorder encoder support
 * 3) Web canvas processing pipeline limits (120 FPS cannot be guaranteed via JS/Canvas)
 */
export function buildVideoCapabilityMatrix(
  report: ActualStreamReport | null
): VideoCapabilityMatrix {
  const codecs = probeSupportedVideoCodecs();

  const activeW = report?.width || 0;
  const activeH = report?.height || 0;
  const maxLong = Math.max(
    report?.maxReportedWidth || 0,
    report?.maxReportedHeight || 0,
    activeW,
    activeH
  );
  const maxShort = Math.min(
    report?.maxReportedWidth || maxLong,
    report?.maxReportedHeight || maxLong
  );
  const maxFps = report?.maxReportedFps || 30;
  const isPortraitSensor = activeH > activeW && activeW > 0;
  const hasStream = Boolean(report && activeW > 0 && activeH > 0);
  const hasRecorder = typeof MediaRecorder !== 'undefined';

  // If the browser didn't expose capabilities yet, keep HD/FHD conservatively probeable only after live stream
  const resolutions: VideoCapabilityMatrix['resolutions'] = [];
  const combinations: VideoQualityCombo[] = [];

  for (const spec of VIDEO_RESOLUTION_SPECS) {
    const targetLong = spec.width;
    const targetShort = spec.height;
    const widthOk = hasStream
      ? isPortraitSensor
        ? Math.max(report!.maxReportedHeight, activeH) >= targetLong &&
          Math.max(report!.maxReportedWidth, activeW) >= targetShort
        : maxLong >= targetLong && maxShort >= targetShort
      : spec.id === 'hd' || spec.id === 'fhd';

    let resSupported = hasRecorder && widthOk;
    let resReason: string | undefined;

    if (!hasRecorder) {
      resSupported = false;
      resReason = 'MediaRecorder indisponível neste navegador.';
    } else if (!widthOk) {
      resReason = `Não disponível neste dispositivo (sensor reporta até ${maxLong}×${maxShort}).`;
    } else if (spec.id === '8k') {
      resReason = 'Requer suporte nativo 8K e codificador HEVC.';
    }

    const availableFps: VideoFrameRateOption[] = [];

    for (const fps of VIDEO_FPS_OPTIONS) {
      let supported = resSupported;
      let reason = resReason;

      if (supported && fps === 120) {
        // Web canvas + MediaRecorder pipeline cannot guarantee genuine 120 FPS capture/encode.
        supported = false;
        reason =
          maxFps >= 100
            ? 'Sensor suporta alta taxa, mas gravação web em 120 FPS requer Camera2 nativo.'
            : '120 FPS não disponível neste dispositivo.';
      } else if (supported && fps === 60) {
        if (hasStream && maxFps < 55) {
          supported = false;
          reason = `Não disponível neste dispositivo (máx. ${maxFps} FPS).`;
        } else if (spec.width >= 3840) {
          // Many browser encoders throttle WebGL canvas capture at 4K60
          supported = maxFps >= 55 && codecs.vp9;
          if (!supported) {
            reason = 'UHD 60 FPS não garantido pelo codificador atual deste navegador.';
          }
        }
      }

      if (supported) {
        availableFps.push(fps);
      }

      combinations.push({
        resolutionId: spec.id,
        fps,
        width: spec.width,
        height: spec.height,
        supported,
        reason,
        mimeType: supported ? codecs.preferredMime : undefined,
        bitrateBps: supported
          ? spec.recommendedBitrateMbps[fps] * 1_000_000
          : undefined,
      });
    }

    resolutions.push({
      spec,
      supported: availableFps.length > 0,
      reason: availableFps.length > 0 ? undefined : resReason,
      availableFps,
    });
  }

  // Pick best reliable auto recommendation
  const preferredOrder: Array<{ resolutionId: Exclude<VideoResolutionPresetId, 'auto'>; fps: VideoFrameRateOption }> = [
    { resolutionId: 'uhd', fps: 30 },
    { resolutionId: 'qhd', fps: 30 },
    { resolutionId: 'fhd', fps: 60 },
    { resolutionId: 'fhd', fps: 30 },
    { resolutionId: 'hd', fps: 60 },
    { resolutionId: 'hd', fps: 30 },
  ];

  const recommended =
    preferredOrder.find((cand) =>
      combinations.some(
        (c) => c.resolutionId === cand.resolutionId && c.fps === cand.fps && c.supported
      )
    ) || { resolutionId: 'hd', fps: 30 };

  return {
    cameraDeviceId: report?.deviceId || null,
    activeWidth: activeW,
    activeHeight: activeH,
    maxReportedWidth: maxLong,
    maxReportedHeight: maxShort,
    maxReportedFps: maxFps,
    encoderSupportsVp9: codecs.vp9,
    encoderSupportsH264: codecs.h264,
    resolutions,
    combinations,
    recommended,
  };
}

/**
 * Builds truthful photo resolution tiers separating:
 * - Native sensor pixel array (unavailable in browsers)
 * - Max supported photo output (only via ImageCapture.getPhotoCapabilities)
 * - Actual stream fallback resolution
 */
export function buildPhotoCapabilityInfo(
  report: ActualStreamReport | null,
  activeDevice?: DetectedCameraDevice | null
): PhotoCapabilityInfo {
  const pc = report?.photoCapabilities;
  const hasPhotoCap = Boolean(pc?.imageWidth?.max && pc?.imageHeight?.max);
  const maxPhotoW = hasPhotoCap ? pc!.imageWidth!.max : undefined;
  const maxPhotoH = hasPhotoCap ? pc!.imageHeight!.max : undefined;

  const verifiedMp =
    maxPhotoW && maxPhotoH
      ? Math.round(((maxPhotoW * maxPhotoH) / 1_000_000) * 10) / 10
      : undefined;

  const streamW = report?.maxReportedWidth || report?.width || 0;
  const streamH = report?.maxReportedHeight || report?.height || 0;

  return {
    sensorPixelArray: activeDevice?.sensorArraySize,
    maxSupportedPhotoOutput:
      maxPhotoW && maxPhotoH ? { width: maxPhotoW, height: maxPhotoH } : undefined,
    usesImageCaptureApi: hasPhotoCap,
    honestWebLimitationNote: hasPhotoCap
      ? undefined
      : 'O navegador não expõe captura bruta do sensor (ex.: 50 MP/108 MP). A resolução máxima disponível vem do fluxo da câmera atual.',
    tiers: [
      {
        id: 'standard',
        label: 'Padrão',
        width: streamW ? Math.min(streamW, 1280) : 1280,
        height: streamH ? Math.min(streamH, 960) : 960,
        supported: true,
        note: 'Equilíbrio rápido para capturas instantâneas.',
      },
      {
        id: 'high',
        label: 'Alta Resolução',
        width: maxPhotoW ? Math.round(maxPhotoW * 0.72) : streamW || undefined,
        height: maxPhotoH ? Math.round(maxPhotoH * 0.72) : streamH || undefined,
        verifiedMegapixels:
          maxPhotoW && maxPhotoH
            ? Math.round(((maxPhotoW * 0.72 * maxPhotoH * 0.72) / 1_000_000) * 10) / 10
            : undefined,
        supported: true,
        note: maxPhotoW
          ? 'Via ImageCapture em resolução elevada.'
          : 'Usa a maior resolução disponível no fluxo da câmera.',
      },
      {
        id: 'max',
        label: 'Resolução Máxima',
        width: maxPhotoW || streamW || undefined,
        height: maxPhotoH || streamH || undefined,
        verifiedMegapixels: verifiedMp,
        supported: hasPhotoCap || streamW > 0,
        note: hasPhotoCap
          ? `Saída fotográfica nativa via ImageCapture (${maxPhotoW}×${maxPhotoH}).`
          : 'Limitado ao tamanho do stream web. Para 50 MP/108 MP nativo, requer app Android (CameraX/Camera2).',
      },
    ],
  };
}

export function formatVideoQualityBadge(
  resolutionId: VideoResolutionPresetId,
  fps: VideoFrameRateOption,
  matrix?: VideoCapabilityMatrix
): string {
  if (resolutionId === 'auto' && matrix) {
    const rec = getResolutionSpecById(matrix.recommended.resolutionId);
    return `AUTO · ${rec.shortLabel} ${matrix.recommended.fps}`;
  }
  if (resolutionId === 'auto') return 'AUTO';
  const spec = getResolutionSpecById(resolutionId);
  return `${spec.shortLabel} · ${fps}`;
}

export function enrichDeviceWithStreamReport(
  devices: DetectedCameraDevice[],
  report: ActualStreamReport
): DetectedCameraDevice[] {
  if (!report.deviceId) return devices;
  return devices.map((d) => {
    if (d.deviceId !== report.deviceId) return d;
    const maxPhotoW = report.photoCapabilities?.imageWidth?.max;
    const maxPhotoH = report.photoCapabilities?.imageHeight?.max;
    const verifiedMp =
      maxPhotoW && maxPhotoH
        ? Math.round(((maxPhotoW * maxPhotoH) / 1_000_000) * 10) / 10
        : undefined;
    return {
      ...d,
      facing: report.facing !== 'unknown' ? report.facing : d.facing,
      maxVideoSize: {
        width: Math.max(d.maxVideoSize?.width || 0, report.maxReportedWidth),
        height: Math.max(d.maxVideoSize?.height || 0, report.maxReportedHeight),
      },
      maxFrameRate: Math.max(d.maxFrameRate || 0, report.maxReportedFps),
      maxPhotoOutput:
        maxPhotoW && maxPhotoH
          ? {
              width: maxPhotoW,
              height: maxPhotoH,
              verifiedPhotoSource: true,
              verifiedMegapixels: verifiedMp,
            }
          : d.maxPhotoOutput,
    };
  });
}
