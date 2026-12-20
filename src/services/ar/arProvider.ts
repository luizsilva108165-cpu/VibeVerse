import type { ARProvider, ARProviderInfo } from '../../types/ar';
import { MediaPipeFaceLandmarkerProvider } from './mediaPipeProvider';

/**
 * Avaliação de integração Snap Camera Kit:
 * O Snap Camera Kit exige credenciais comerciais de parceiro (apiToken e lensGroupId)
 * e pacotes de lentes proprietários que não estão configurados neste ambiente.
 * Para manter a arquitetura aberta e pronta para futura substituição, o VibeVerse
 * define a interface modular ARProvider e utiliza o MediaPipe Face Landmarker
 * (478 marcos faciais + 52 expressões em tempo real, processamento 100% local).
 */
export const SNAP_CAMERA_KIT_INFO: ARProviderInfo = {
  id: 'snap-camera-kit',
  name: 'Snap Camera Kit',
  available: false,
  note: 'Não configurado neste ambiente: requer credenciais de parceiro (API Token / Lens Group ID).',
};

export function createDefaultARProvider(): ARProvider {
  return new MediaPipeFaceLandmarkerProvider();
}

export function getAvailableARProviders(): ARProviderInfo[] {
  return [
    {
      id: 'mediapipe-face-landmarker',
      name: 'MediaPipe Face Landmarker',
      available: true,
      note: 'Rastreamento facial local em tempo real (478 pontos, expressões e até 2 rostos).',
    },
    SNAP_CAMERA_KIT_INFO,
  ];
}
