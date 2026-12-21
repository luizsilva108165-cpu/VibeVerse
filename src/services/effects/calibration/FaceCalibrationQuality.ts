import type { TrackedFace } from '../../../types/ar';
import type {
  CalibrationFrameEvaluation,
  CalibrationQualityGrade,
  CalibrationSample,
  CalibrationStageSpec,
} from './FaceCalibrationTypes';

export interface QualityInput {
  faces: TrackedFace[];
  stage: CalibrationStageSpec;
  brightness: number; // 0..1
  previousPose?: { yaw: number; pitch: number; roll: number } | null;
}

export function evaluateCalibrationFrame(input: QualityInput): CalibrationFrameEvaluation {
  const { faces, stage, brightness, previousPose } = input;

  if (!faces || faces.length === 0) {
    return {
      ok: false,
      poseAligned: false,
      stabilityScore: 0,
      qualityScore: 0,
      feedbackPt: 'Posicione seu rosto dentro da moldura.',
    };
  }

  if (faces.length > 1) {
    return {
      ok: false,
      poseAligned: false,
      stabilityScore: 0,
      qualityScore: 0.2,
      feedbackPt: 'Apenas uma pessoa deve aparecer durante a calibração.',
    };
  }

  const face = faces[0];
  if (brightness < 0.2) {
    return {
      ok: false,
      poseAligned: false,
      stabilityScore: 0,
      qualityScore: 0.25,
      feedbackPt: 'A iluminação está baixa. Procure um local mais claro.',
    };
  }

  if (face.pose.faceWidth < 0.2) {
    return {
      ok: false,
      poseAligned: false,
      stabilityScore: 0,
      qualityScore: 0.35,
      feedbackPt: 'Aproxime um pouco o rosto da câmera.',
    };
  }

  if (face.pose.faceWidth > 0.78) {
    return {
      ok: false,
      poseAligned: false,
      stabilityScore: 0,
      qualityScore: 0.35,
      feedbackPt: 'Afaste um pouco o rosto da câmera.',
    };
  }

  const { yaw, pitch, roll } = face.pose;
  const poseAligned =
    yaw >= stage.targetYawMin &&
    yaw <= stage.targetYawMax &&
    pitch >= stage.targetPitchMin &&
    pitch <= stage.targetPitchMax;

  let stabilityScore = 1;
  if (previousPose) {
    const delta =
      Math.abs(yaw - previousPose.yaw) +
      Math.abs(pitch - previousPose.pitch) +
      Math.abs(roll - previousPose.roll) * 0.5;
    stabilityScore = Math.max(0, Math.min(1, 1 - delta / 0.22));
  }

  const confidence = face.confidence ?? 0.8;
  const lightingScore = Math.min(1, brightness / 0.55);
  const qualityScore = Math.max(
    0,
    Math.min(1, confidence * 0.45 + lightingScore * 0.25 + stabilityScore * 0.3)
  );

  if (!poseAligned) {
    return {
      ok: false,
      poseAligned: false,
      stabilityScore,
      qualityScore,
      feedbackPt: stage.instructionPt,
    };
  }

  if (stabilityScore < 0.45) {
    return {
      ok: false,
      poseAligned: true,
      stabilityScore,
      qualityScore,
      feedbackPt: 'Mantenha o rosto firme por um instante...',
    };
  }

  return {
    ok: true,
    poseAligned: true,
    stabilityScore,
    qualityScore,
    feedbackPt: 'Perfeito! Capturando ângulo...',
  };
}

export function gradeCalibrationSession(samples: CalibrationSample[]): {
  grade: CalibrationQualityGrade;
  score: number;
} {
  if (samples.length === 0) {
    return { grade: 'FAILED', score: 0 };
  }

  const coveredStages = new Set(samples.map((s) => s.stageId)).size;
  const avgConfidence =
    samples.reduce((acc, s) => acc + s.confidence, 0) / samples.length;
  const avgBrightness =
    samples.reduce((acc, s) => acc + s.brightness, 0) / samples.length;

  const coverageFactor = Math.min(1, coveredStages / 6);
  const lightFactor = Math.min(1, avgBrightness / 0.5);
  const score = Math.round(
    (coverageFactor * 0.58 + avgConfidence * 0.27 + lightFactor * 0.15) * 100
  );

  if (coveredStages < 4 || samples.length < 4) {
    return { grade: 'INCOMPLETE', score };
  }
  if (score >= 88 && coveredStages === 6) return { grade: 'EXCELLENT', score };
  if (score >= 76 && coveredStages >= 5) return { grade: 'GOOD', score };
  if (score >= 60) return { grade: 'ACCEPTABLE', score };
  return { grade: 'INCOMPLETE', score };
}
