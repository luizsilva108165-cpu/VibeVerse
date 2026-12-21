import type { PersonalizedARAnchorOffsets } from '../../ar/three/ThreeAROverlayRenderer';

export type OnboardingState =
  | 'NOT_STARTED'
  | 'INTRO_SHOWN'
  | 'CALIBRATION_IN_PROGRESS'
  | 'CALIBRATED'
  | 'SKIPPED'
  | 'RETRY_REQUIRED';

export type CalibrationStageId =
  | 'frontal_initial'
  | 'turn_left'
  | 'turn_right'
  | 'look_up'
  | 'look_down'
  | 'frontal_final';

export interface CalibrationStageSpec {
  id: CalibrationStageId;
  index: number;
  title: string;
  instructionPt: string;
  targetYawMin: number;
  targetYawMax: number;
  targetPitchMin: number;
  targetPitchMax: number;
  requiredStableFrames: number;
}

export const CALIBRATION_STAGES: readonly CalibrationStageSpec[] = [
  {
    id: 'frontal_initial',
    index: 0,
    title: 'Posição frontal',
    instructionPt: 'Olhe diretamente para a câmera.',
    targetYawMin: -0.18,
    targetYawMax: 0.18,
    targetPitchMin: -0.18,
    targetPitchMax: 0.18,
    requiredStableFrames: 8,
  },
  {
    id: 'turn_left',
    index: 1,
    title: 'Perfil esquerdo',
    instructionPt: 'Vire lentamente o rosto para a esquerda.',
    targetYawMin: -0.75,
    targetYawMax: -0.22,
    targetPitchMin: -0.28,
    targetPitchMax: 0.28,
    requiredStableFrames: 7,
  },
  {
    id: 'turn_right',
    index: 2,
    title: 'Perfil direito',
    instructionPt: 'Agora vire lentamente para a direita.',
    targetYawMin: 0.22,
    targetYawMax: 0.75,
    targetPitchMin: -0.28,
    targetPitchMax: 0.28,
    requiredStableFrames: 7,
  },
  {
    id: 'look_up',
    index: 3,
    title: 'Inclinação superior',
    instructionPt: 'Levante lentamente o rosto.',
    targetYawMin: -0.25,
    targetYawMax: 0.25,
    targetPitchMin: -0.68,
    targetPitchMax: -0.18,
    requiredStableFrames: 6,
  },
  {
    id: 'look_down',
    index: 4,
    title: 'Inclinação inferior',
    instructionPt: 'Abaixe lentamente o rosto.',
    targetYawMin: -0.25,
    targetYawMax: 0.25,
    targetPitchMin: 0.18,
    targetPitchMax: 0.68,
    requiredStableFrames: 6,
  },
  {
    id: 'frontal_final',
    index: 5,
    title: 'Verificação final',
    instructionPt: 'Volte a olhar diretamente para a câmera.',
    targetYawMin: -0.18,
    targetYawMax: 0.18,
    targetPitchMin: -0.18,
    targetPitchMax: 0.18,
    requiredStableFrames: 8,
  },
] as const;

export type CalibrationQualityGrade =
  | 'EXCELLENT'
  | 'GOOD'
  | 'ACCEPTABLE'
  | 'INCOMPLETE'
  | 'FAILED';

export interface CalibrationSample {
  stageId: CalibrationStageId;
  ratios: number[];
  yaw: number;
  pitch: number;
  roll: number;
  confidence: number;
  brightness: number;
  eyeWidthRatio: number;
  noseBridgeOffset: number;
  foreheadHeightRatio: number;
  timestampMs: number;
}

export interface FaceGeometryDescriptor {
  /** Pose-normalized, distance-invariant anatomical ratios derived from MediaPipe landmarks */
  ratios: number[];
  /** Number of samples averaged */
  sampleCount: number;
  /** Number of distinct head-pose angles covered */
  poseCoverageCount: number;
  /** Honest limitation notice required by Addendum B */
  limitationNote: string;
}

export interface FaceCalibrationProfile {
  id: string;
  label: string;
  createdAt: number;
  updatedAt: number;
  qualityGrade: CalibrationQualityGrade;
  qualityScore: number; // 0..100
  descriptor: FaceGeometryDescriptor;
  anchorOffsets: PersonalizedARAnchorOffsets;
  /** Privacy marker guaranteeing zero raw photos/videos are persisted */
  containsRawImages: false;
  storedLocallyOnly: true;
}

export type FaceMatchState =
  | 'MATCH_CONFIRMED'
  | 'MATCH_PROBABLE'
  | 'MATCH_UNCERTAIN'
  | 'DIFFERENT_PROFILE_SUSPECTED'
  | 'MULTIPLE_FACES'
  | 'FACE_NOT_DETECTED';

export interface FaceMatchResult {
  state: FaceMatchState;
  bestProfileId: string | null;
  similarity: number; // 0..1
  confidence: number; // 0..1
  shouldOfferCalibration: boolean;
}

export interface CalibrationFrameEvaluation {
  ok: boolean;
  poseAligned: boolean;
  stabilityScore: number; // 0..1
  qualityScore: number; // 0..1
  feedbackPt: string;
}

export type CalibrationEncryptionMode =
  | 'native-secure-storage'
  | 'webcrypto-aes-gcm'
  | 'session-only-fallback';

export interface CalibrationStorageStatus {
  encryptionMode: CalibrationEncryptionMode;
  persistentEncrypted: boolean;
  profileCount: number;
  activeProfileId: string | null;
  onboardingState: OnboardingState;
}
