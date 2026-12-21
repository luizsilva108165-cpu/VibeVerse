import type { TrackedFace } from '../../../types/ar';
import {
  CALIBRATION_STAGES,
  type CalibrationSample,
  type CalibrationStageSpec,
  type FaceCalibrationProfile,
} from './FaceCalibrationTypes';
import { evaluateCalibrationFrame, gradeCalibrationSession } from './FaceCalibrationQuality';
import {
  buildCalibrationSample,
  buildFaceGeometryDescriptor,
  estimatePersonalizedAnchorOffsets,
} from './FaceGeometryEstimator';

export interface WizardTickState {
  stage: CalibrationStageSpec;
  stageIndex: number;
  totalStages: number;
  stageProgress: number; // 0..1
  overallProgress: number; // 0..1
  feedbackPt: string;
  completed: boolean;
  poseAligned: boolean;
}

export class FaceCalibrationController {
  private stageIndex = 0;
  private stableCount = 0;
  private samples: CalibrationSample[] = [];
  private previousPose: { yaw: number; pitch: number; roll: number } | null = null;
  private popupCooldownUntilMs = 0;

  public reset(): void {
    this.stageIndex = 0;
    this.stableCount = 0;
    this.samples = [];
    this.previousPose = null;
  }

  public getCurrentStage(): CalibrationStageSpec {
    return CALIBRATION_STAGES[Math.min(this.stageIndex, CALIBRATION_STAGES.length - 1)];
  }

  public getSamples(): CalibrationSample[] {
    return [...this.samples];
  }

  public isPopupOnCooldown(nowMs = Date.now()): boolean {
    return nowMs < this.popupCooldownUntilMs;
  }

  /**
   * Dismissing the second-person popup starts a generous session cooldown so it
   * never annoys the user and never alters or saves any profile data.
   */
  public dismissNewFacePopup(cooldownMs = 5 * 60 * 1000, nowMs = Date.now()): void {
    this.popupCooldownUntilMs = nowMs + cooldownMs;
  }

  public processFrame(
    faces: TrackedFace[],
    brightness = 0.65,
    timestampMs = Date.now()
  ): WizardTickState {
    const stage = this.getCurrentStage();
    const totalStages = CALIBRATION_STAGES.length;

    if (this.stageIndex >= totalStages) {
      return {
        stage,
        stageIndex: totalStages - 1,
        totalStages,
        stageProgress: 1,
        overallProgress: 1,
        feedbackPt: 'Mapeamento concluído! Confirme para salvar localmente.',
        completed: true,
        poseAligned: true,
      };
    }

    const evalRes = evaluateCalibrationFrame({
      faces,
      stage,
      brightness,
      previousPose: this.previousPose,
    });

    if (faces.length === 1) {
      this.previousPose = {
        yaw: faces[0].pose.yaw,
        pitch: faces[0].pose.pitch,
        roll: faces[0].pose.roll,
      };
    } else {
      this.previousPose = null;
    }

    if (evalRes.ok && faces.length === 1) {
      const sample = buildCalibrationSample(stage.id, faces[0], brightness, timestampMs);
      if (sample) {
        this.samples.push(sample);
        this.stableCount += 1;
      }
      if (this.stableCount >= stage.requiredStableFrames) {
        this.stageIndex += 1;
        this.stableCount = 0;
      }
    } else if (!evalRes.poseAligned) {
      this.stableCount = Math.max(0, this.stableCount - 1);
    }

    const completed = this.stageIndex >= totalStages;
    const activeStage = this.getCurrentStage();
    const stageProgress = completed
      ? 1
      : Math.min(1, this.stableCount / activeStage.requiredStableFrames);
    const overallProgress = completed
      ? 1
      : (this.stageIndex + stageProgress) / totalStages;

    return {
      stage: activeStage,
      stageIndex: Math.min(this.stageIndex, totalStages - 1),
      totalStages,
      stageProgress,
      overallProgress,
      feedbackPt: completed
        ? 'Mapeamento concluído! Confirme para salvar localmente.'
        : evalRes.feedbackPt,
      completed,
      poseAligned: evalRes.poseAligned,
    };
  }

  public finalizeProfile(label?: string): FaceCalibrationProfile {
    const { grade, score } = gradeCalibrationSession(this.samples);
    const descriptor = buildFaceGeometryDescriptor(this.samples);
    const anchorOffsets = estimatePersonalizedAnchorOffsets(this.samples);
    const now = Date.now();
    const id = `profile_${now}_${Math.floor(Math.random() * 1000)}`;

    return {
      id,
      label: label?.trim() || 'Meu rosto',
      createdAt: now,
      updatedAt: now,
      qualityGrade: grade,
      qualityScore: score,
      descriptor,
      anchorOffsets,
      containsRawImages: false,
      storedLocallyOnly: true,
    };
  }
}
