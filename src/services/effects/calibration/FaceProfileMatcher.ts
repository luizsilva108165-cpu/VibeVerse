import type { TrackedFace } from '../../../types/ar';
import type {
  FaceCalibrationProfile,
  FaceMatchResult,
  FaceMatchState,
} from './FaceCalibrationTypes';
import { extractNormalizedFaceRatios } from './FaceGeometryEstimator';

/**
 * Computes similarity (0..1) between two pose-normalized anatomical ratio vectors
 * using a blend of normalized L1 distance and cosine similarity.
 */
export function computeDescriptorSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  let absRelDiff = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
    const denom = Math.max(0.05, (Math.abs(a[i]) + Math.abs(b[i])) * 0.5);
    absRelDiff += Math.abs(a[i] - b[i]) / denom;
  }

  const cosine = dot / Math.max(1e-6, Math.sqrt(normA) * Math.sqrt(normB));
  const meanRelDiff = absRelDiff / a.length;
  // Convert relative geometric difference into a sensitive 0..1 similarity score
  const l1Score = Math.max(0, 1 - meanRelDiff * 4.2);
  const cosScore = Math.max(0, Math.min(1, (cosine - 0.94) / 0.06));
  return Math.max(0, Math.min(1, l1Score * 0.9 + cosScore * 0.1));
}

export class FaceProfileMatcher {
  private differentStreak = 0;
  private matchStreak = 0;
  private windowScores: number[] = [];
  private readonly requiredDifferentFrames: number;
  private readonly maxWindowSize: number;

  constructor(requiredDifferentFrames = 6, maxWindowSize = 8) {
    this.requiredDifferentFrames = requiredDifferentFrames;
    this.maxWindowSize = maxWindowSize;
  }

  public reset(): void {
    this.differentStreak = 0;
    this.matchStreak = 0;
    this.windowScores = [];
  }

  /**
   * Compares live tracked faces against locally saved calibration profiles.
   * Uses multi-frame hysteresis so turning the head, changing distance, or
   * lighting shifts never spam false-positive "Novo rosto detectado" popups.
   */
  public evaluate(
    faces: TrackedFace[],
    profiles: FaceCalibrationProfile[]
  ): FaceMatchResult {
    if (!faces || faces.length === 0) {
      this.differentStreak = 0;
      return {
        state: 'FACE_NOT_DETECTED',
        bestProfileId: null,
        similarity: 0,
        confidence: 0,
        shouldOfferCalibration: false,
      };
    }

    if (faces.length > 1) {
      return {
        state: 'MULTIPLE_FACES',
        bestProfileId: null,
        similarity: 0,
        confidence: 0.2,
        shouldOfferCalibration: false,
      };
    }

    if (profiles.length === 0) {
      return {
        state: 'FACE_NOT_DETECTED',
        bestProfileId: null,
        similarity: 0,
        confidence: 0,
        shouldOfferCalibration: false,
      };
    }

    const face = faces[0];
    // Ignore extreme angles to avoid false positives when user looks far away
    if (Math.abs(face.pose.yaw) > 0.58 || Math.abs(face.pose.pitch) > 0.52) {
      return {
        state: 'MATCH_UNCERTAIN',
        bestProfileId: null,
        similarity: 0.5,
        confidence: 0.3,
        shouldOfferCalibration: false,
      };
    }

    const liveRatios = extractNormalizedFaceRatios(face);
    if (!liveRatios) {
      return {
        state: 'MATCH_UNCERTAIN',
        bestProfileId: null,
        similarity: 0,
        confidence: 0.1,
        shouldOfferCalibration: false,
      };
    }

    let bestProfileId: string | null = null;
    let bestSim = 0;
    for (const p of profiles) {
      const sim = computeDescriptorSimilarity(liveRatios, p.descriptor.ratios);
      if (sim > bestSim) {
        bestSim = sim;
        bestProfileId = p.id;
      }
    }

    this.windowScores.push(bestSim);
    if (this.windowScores.length > this.maxWindowSize) {
      this.windowScores.shift();
    }
    const smoothedSim =
      this.windowScores.reduce((a, b) => a + b, 0) / this.windowScores.length;

    let state: FaceMatchState;
    if (smoothedSim >= 0.8) {
      state = 'MATCH_CONFIRMED';
      this.matchStreak += 1;
      this.differentStreak = 0;
    } else if (smoothedSim >= 0.66) {
      state = 'MATCH_PROBABLE';
      this.matchStreak += 1;
      this.differentStreak = Math.max(0, this.differentStreak - 1);
    } else if (smoothedSim >= 0.5) {
      state = 'MATCH_UNCERTAIN';
      this.differentStreak = Math.max(0, this.differentStreak - 1);
    } else {
      this.differentStreak += 1;
      this.matchStreak = 0;
      state =
        this.differentStreak >= this.requiredDifferentFrames
          ? 'DIFFERENT_PROFILE_SUSPECTED'
          : 'MATCH_UNCERTAIN';
    }

    return {
      state,
      bestProfileId: smoothedSim >= 0.5 ? bestProfileId : null,
      similarity: Number(smoothedSim.toFixed(4)),
      confidence: Number((face.confidence ?? 0.8).toFixed(4)),
      shouldOfferCalibration: state === 'DIFFERENT_PROFILE_SUSPECTED',
    };
  }
}
