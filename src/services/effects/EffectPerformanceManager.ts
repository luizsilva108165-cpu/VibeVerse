import type { PerformanceTier } from '../performanceManager';

export interface EffectQualityBudget {
  tier: PerformanceTier;
  trackingIntervalMs: number;
  maxFaces: number;
  enableBloomPass: boolean;
  enableMotionParticles: boolean;
  maxPreviewDimension: number;
  carouselBlurEnabled: boolean;
}

export function getEffectQualityBudget(tier: PerformanceTier): EffectQualityBudget {
  switch (tier) {
    case 'low':
      return {
        tier,
        trackingIntervalMs: 110,
        maxFaces: 1,
        enableBloomPass: false,
        enableMotionParticles: false,
        maxPreviewDimension: 720,
        carouselBlurEnabled: false,
      };
    case 'balanced':
      return {
        tier,
        trackingIntervalMs: 65,
        maxFaces: 2,
        enableBloomPass: true,
        enableMotionParticles: true,
        maxPreviewDimension: 1080,
        carouselBlurEnabled: true,
      };
    case 'high':
    default:
      return {
        tier,
        trackingIntervalMs: 33,
        maxFaces: 2,
        enableBloomPass: true,
        enableMotionParticles: true,
        maxPreviewDimension: 1440,
        carouselBlurEnabled: true,
      };
  }
}
