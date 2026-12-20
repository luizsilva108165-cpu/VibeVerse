import type { CameraMode, CaptureModeMeta } from '../types';
import type { ARLens } from '../types/ar';

export const CAPTURE_MODES: CaptureModeMeta[] = [
  {
    id: 'photo',
    name: 'Foto',
    shortLabel: 'FOTO',
    supportedMedia: 'photo',
    description: 'Captura fotográfica completa com filtros, lentes AR, proporções, timer e flash.',
    requiredCapabilities: [],
    allowsARLenses: true,
    allowsOpticalEffects: true,
    allowsSimulatedCameras: true,
  },
  {
    id: 'portrait',
    name: 'Retrato',
    shortLabel: 'RETRATO',
    supportedMedia: 'photo',
    description: 'Separação entre pessoa e fundo via segmentação de imagem com desfoque ajustável.',
    requiredCapabilities: ['segmentação-de-pessoa'],
    allowsARLenses: true,
    allowsOpticalEffects: true,
    allowsSimulatedCameras: true,
    defaultFilterId: 'clean-skin',
  },
  {
    id: 'food',
    name: 'Comida',
    shortLabel: 'COMIDA',
    supportedMedia: 'photo',
    description: 'Cores naturais quentes, realce de textura, toque para foco e desfoque seletivo de fundo.',
    requiredCapabilities: [],
    allowsARLenses: false,
    allowsOpticalEffects: true,
    allowsSimulatedCameras: true,
    defaultFilterId: 'warm-tone',
  },
  {
    id: 'video',
    name: 'Vídeo',
    shortLabel: 'VÍDEO',
    supportedMedia: 'video',
    description: 'Gravação de vídeo com filtros em tempo real, lentes AR e áudio quando suportado.',
    requiredCapabilities: ['mediarecorder'],
    allowsARLenses: true,
    allowsOpticalEffects: true,
    allowsSimulatedCameras: true,
  },
  {
    id: 'timelapse',
    name: 'Time-lapse',
    shortLabel: 'TIME-LAPSE',
    supportedMedia: 'video',
    description: 'Captura quadros em intervalos reais (0,5s a 10s) e monta um vídeo acelerado.',
    requiredCapabilities: ['mediarecorder'],
    allowsARLenses: false,
    allowsOpticalEffects: true,
    allowsSimulatedCameras: true,
  },
  {
    id: 'slowmo',
    name: 'Câmera Lenta',
    shortLabel: 'CÂM. LENTA',
    supportedMedia: 'video',
    description: 'Usa alta taxa de quadros real quando suportada ou modo lento por software rotulado.',
    requiredCapabilities: ['mediarecorder'],
    allowsARLenses: false,
    allowsOpticalEffects: true,
    allowsSimulatedCameras: true,
  },
  {
    id: 'night',
    name: 'Noite',
    shortLabel: 'NOITE',
    supportedMedia: 'photo',
    description: 'Assistência noturna com recuperação de sombras, controle de altas-luzes e fusão de quadros.',
    requiredCapabilities: [],
    allowsARLenses: false,
    allowsOpticalEffects: true,
    allowsSimulatedCameras: true,
  },
];

export function getCaptureModeById(id: CameraMode): CaptureModeMeta {
  return CAPTURE_MODES.find((m) => m.id === id) || CAPTURE_MODES[0];
}

export function isLensCompatibleWithMode(lens: ARLens, mode: CameraMode): boolean {
  if (lens.id === 'ar-none') return true;
  if (lens.availability !== 'live') return false;
  const meta = getCaptureModeById(mode);
  if (!meta.allowsARLenses) return false;
  if (meta.supportedMedia === 'video') {
    return lens.compatibleMedia.includes('live-camera') || lens.compatibleMedia.includes('imported-video');
  }
  return lens.compatibleMedia.includes('live-camera');
}

export const TIMELAPSE_INTERVALS = [0.5, 1, 2, 5, 10] as const;
export const SLOWMO_SPEEDS = [1, 0.75, 0.5, 0.25] as const;
export const PORTRAIT_BLUR_LEVELS = [
  { id: 'subtle' as const, label: 'Sutil', px: 6 },
  { id: 'medium' as const, label: 'Médio', px: 14 },
  { id: 'strong' as const, label: 'Forte', px: 24 },
];
