import type { NormalizedLandmark, TrackedFace } from '../../../types/ar';
import type { PersonalizedARAnchorOffsets } from '../../ar/three/ThreeAROverlayRenderer';
import type {
  CalibrationSample,
  FaceGeometryDescriptor,
} from './FaceCalibrationTypes';

export const SINGLE_CAMERA_LIMITATION_NOTE =
  'Mapeamento proporcional estimado a partir de uma única câmera RGB; não equivale à fotogrametria 3D métrica nem é utilizado como verificação de identidade.';

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Extracts a pose-normalized, distance-invariant anatomical ratio vector
 * using MediaPipe FaceLandmarker keypoints. Never stores raw pixels or photos.
 */
export function extractNormalizedFaceRatios(face: TrackedFace): number[] | null {
  const lm = face.landmarks;
  if (!lm || lm.length < 400) return null;

  const leftEyeOuter = lm[33];
  const leftEyeInner = lm[133];
  const rightEyeInner = lm[362];
  const rightEyeOuter = lm[263];
  const noseTip = lm[1];
  const noseBridge = lm[168];
  const noseLeft = lm[129];
  const noseRight = lm[358];
  const mouthLeft = lm[61];
  const mouthRight = lm[291];
  const upperLip = lm[13];
  const lowerLip = lm[14];
  const chin = lm[152];
  const forehead = lm[10];
  const cheekLeft = lm[234];
  const cheekRight = lm[454];
  const jawLeft = lm[172];
  const jawRight = lm[397];

  const interOcular = Math.max(0.001, dist2D(leftEyeOuter, rightEyeOuter));
  const faceHeight = Math.max(0.001, dist2D(forehead, chin));
  const faceWidth = Math.max(0.001, dist2D(cheekLeft, cheekRight));
  const innerEyeSpan = dist2D(leftEyeInner, rightEyeInner);
  const noseWidth = dist2D(noseLeft, noseRight);
  const noseLength = dist2D(noseBridge, noseTip);
  const mouthWidth = dist2D(mouthLeft, mouthRight);
  const jawWidth = dist2D(jawLeft, jawRight);
  const eyeToMouth = dist2D(noseBridge, {
    x: (upperLip.x + lowerLip.x) * 0.5,
    y: (upperLip.y + lowerLip.y) * 0.5,
    z: 0,
  });
  const mouthToChin = dist2D(lowerLip, chin);
  const leftEyeWidth = dist2D(leftEyeOuter, leftEyeInner);
  const rightEyeWidth = dist2D(rightEyeInner, rightEyeOuter);

  // Subtle horizontal foreshortening compensation under moderate yaw
  const yawCos = Math.max(0.55, Math.cos(Math.min(1.0, Math.abs(face.pose.yaw)) * 1.15));
  const pitchCos = Math.max(0.65, Math.cos(Math.min(1.0, Math.abs(face.pose.pitch)) * 0.95));

  const ratios = [
    (interOcular / faceWidth) / yawCos,
    (faceWidth / faceHeight) * (pitchCos / yawCos),
    innerEyeSpan / interOcular,
    noseWidth / interOcular,
    (noseLength / faceHeight) / pitchCos,
    mouthWidth / interOcular,
    jawWidth / faceWidth,
    (eyeToMouth / faceHeight) / pitchCos,
    (mouthToChin / faceHeight) / pitchCos,
    (leftEyeWidth + rightEyeWidth) / (2 * interOcular),
  ];

  if (ratios.some((v) => !Number.isFinite(v) || v <= 0)) return null;
  return ratios;
}

export function buildCalibrationSample(
  stageId: CalibrationSample['stageId'],
  face: TrackedFace,
  brightness = 0.65,
  timestampMs = Date.now()
): CalibrationSample | null {
  const ratios = extractNormalizedFaceRatios(face);
  if (!ratios) return null;

  const lm = face.landmarks;
  const interOcular = Math.max(0.001, dist2D(lm[33], lm[263]));
  const faceHeight = Math.max(0.001, dist2D(lm[10], lm[152]));
  const eyeCenterY = (lm[33].y + lm[263].y) * 0.5;
  const noseBridgeOffset = (eyeCenterY - lm[168].y) / interOcular;
  const foreheadHeightRatio = (eyeCenterY - lm[10].y) / faceHeight;
  const eyeWidthRatio = dist2D(lm[234], lm[454]) / interOcular;

  return {
    stageId,
    ratios,
    yaw: face.pose.yaw,
    pitch: face.pose.pitch,
    roll: face.pose.roll,
    confidence: face.confidence ?? 0.82,
    brightness,
    eyeWidthRatio,
    noseBridgeOffset,
    foreheadHeightRatio,
    timestampMs,
  };
}

export function buildFaceGeometryDescriptor(
  samples: CalibrationSample[]
): FaceGeometryDescriptor {
  if (samples.length === 0) {
    return {
      ratios: [],
      sampleCount: 0,
      poseCoverageCount: 0,
      limitationNote: SINGLE_CAMERA_LIMITATION_NOTE,
    };
  }

  const dim = samples[0].ratios.length;
  const avg = new Array<number>(dim).fill(0);
  const stageSet = new Set<string>();

  for (const s of samples) {
    stageSet.add(s.stageId);
    for (let i = 0; i < dim; i++) {
      avg[i] += s.ratios[i];
    }
  }
  for (let i = 0; i < dim; i++) {
    avg[i] = Number((avg[i] / samples.length).toFixed(5));
  }

  return {
    ratios: avg,
    sampleCount: samples.length,
    poseCoverageCount: stageSet.size,
    limitationNote: SINGLE_CAMERA_LIMITATION_NOTE,
  };
}

/**
 * Computes conservative, anatomically grounded AR anchor offsets so glasses,
 * crowns, headbands, and earrings fit closer to the calibrated person's proportions.
 */
export function estimatePersonalizedAnchorOffsets(
  samples: CalibrationSample[]
): PersonalizedARAnchorOffsets {
  if (!samples.length) {
    return { scaleMultiplier: 1, yOffset: 0, zOffset: 0, eyewearOffsetY: 0, headwearOffsetY: 0 };
  }

  const avgEyeWidthRatio =
    samples.reduce((acc, s) => acc + s.eyeWidthRatio, 0) / samples.length;
  const avgBridge =
    samples.reduce((acc, s) => acc + s.noseBridgeOffset, 0) / samples.length;
  const avgForehead =
    samples.reduce((acc, s) => acc + s.foreheadHeightRatio, 0) / samples.length;

  // Reference averages derived from canonical frontal neutral face geometry
  const scaleMultiplier = Math.max(0.88, Math.min(1.16, avgEyeWidthRatio / 1.56));
  const eyewearOffsetY = Math.max(-0.1, Math.min(0.1, (avgBridge - 0.04) * 0.6));
  const headwearOffsetY = Math.max(-0.14, Math.min(0.14, (avgForehead - 0.36) * 0.8));

  return {
    scaleMultiplier: Number(scaleMultiplier.toFixed(4)),
    yOffset: 0,
    zOffset: 0,
    eyewearOffsetY: Number(eyewearOffsetY.toFixed(4)),
    headwearOffsetY: Number(headwearOffsetY.toFixed(4)),
  };
}
