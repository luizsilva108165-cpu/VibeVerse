import type { AdaptiveProfileId } from '../deviceIntelligence';
import { inspectDeviceIntelligence } from '../deviceIntelligence';
import type {
  ImagingProcessingCapabilities,
  ImagingProfileId,
} from '../../types/localImaging';

export function mapAdaptiveProfileToImagingProfile(
  profile: AdaptiveProfileId
): ImagingProfileId {
  if (profile === 'entry') return 'low';
  if (profile === 'balanced') return 'balanced';
  if (profile === 'high') return 'high';
  return 'flagship';
}

export interface ImagingProfileBudget {
  profile: ImagingProfileId;
  maxProcessingMegapixels: number;
  denoiseRadius: 1 | 2;
  allowLocalContrast: boolean;
  allowWebGLPipeline: boolean;
  maxUpscaleMegapixels: number;
}

export function getImagingProfileBudget(profile: ImagingProfileId): ImagingProfileBudget {
  switch (profile) {
    case 'low':
      return {
        profile: 'low',
        maxProcessingMegapixels: 4,
        denoiseRadius: 1,
        allowLocalContrast: false,
        allowWebGLPipeline: true,
        maxUpscaleMegapixels: 12,
      };
    case 'balanced':
      return {
        profile: 'balanced',
        maxProcessingMegapixels: 8,
        denoiseRadius: 1,
        allowLocalContrast: true,
        allowWebGLPipeline: true,
        maxUpscaleMegapixels: 16,
      };
    case 'high':
      return {
        profile: 'high',
        maxProcessingMegapixels: 12,
        denoiseRadius: 2,
        allowLocalContrast: true,
        allowWebGLPipeline: true,
        maxUpscaleMegapixels: 24,
      };
    case 'flagship':
      return {
        profile: 'flagship',
        maxProcessingMegapixels: 20,
        denoiseRadius: 2,
        allowLocalContrast: true,
        allowWebGLPipeline: true,
        maxUpscaleMegapixels: 36,
      };
  }
}

export function getDefaultSyncCapabilities(): ImagingProcessingCapabilities {
  const hasDoc = typeof document !== 'undefined';
  const hasOffscreen = typeof OffscreenCanvas !== 'undefined';
  const hasWorker = typeof Worker !== 'undefined';
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const profile: ImagingProfileId =
    cores <= 4 ? 'low' : cores <= 6 ? 'balanced' : cores >= 8 ? 'high' : 'balanced';
  const budget = getImagingProfileBudget(profile);

  return {
    platform: 'web',
    profile,
    webgl2Supported: false,
    webglSupported: false,
    canvas2dSupported: hasDoc || hasOffscreen,
    offscreenCanvasSupported: hasOffscreen,
    webWorkerSupported: hasWorker,
    maxTextureSize: 4096,
    maxProcessingMegapixels: budget.maxProcessingMegapixels,
    denoiseRadius: budget.denoiseRadius,
    allowLocalContrast: budget.allowLocalContrast,
    allowWebGLPipeline: false,
    likelySoftwareRenderer: false,
    localFaceModelAvailable: false,
    localSegmenterAvailable: false,
    memoryBudgetMb: null,
    thermalStatus: 'unknown',
  };
}

let cachedCapabilities: ImagingProcessingCapabilities | null = null;

/**
 * Inspects device GPU, RAM, thermal state, platform, and offline capabilities
 * by reusing existing VibeVerse deviceIntelligence without ANY external network calls.
 */
export async function detectImageProcessingCapabilities(
  forceRefresh = false
): Promise<ImagingProcessingCapabilities> {
  if (cachedCapabilities && !forceRefresh) {
    return cachedCapabilities;
  }

  try {
    const intel = await inspectDeviceIntelligence({ forceGpuProbe: forceRefresh });
    let profile = mapAdaptiveProfileToImagingProfile(intel.recommendedProfile);

    // Protect thermal & low-memory devices across Android, iOS, and HarmonyOS
    if (
      intel.thermalStatus === 'severe' ||
      intel.thermalStatus === 'critical' ||
      intel.lowMemory ||
      intel.isLowRamDevice
    ) {
      profile = 'low';
    } else if (intel.thermalStatus === 'moderate' && (profile === 'flagship' || profile === 'high')) {
      profile = 'balanced';
    } else if (intel.isPowerSaveMode && profile === 'flagship') {
      profile = 'high';
    }

    const budget = getImagingProfileBudget(profile);
    const hasOffscreen = typeof OffscreenCanvas !== 'undefined';
    const hasWorker = typeof Worker !== 'undefined';
    const allowWebGL =
      intel.gpu.webgl2Supported &&
      !intel.gpu.likelySoftwareRenderer &&
      intel.gpu.maxTextureSize >= 2048;

    cachedCapabilities = {
      platform: intel.platform,
      profile,
      webgl2Supported: intel.gpu.webgl2Supported,
      webglSupported: intel.gpu.webglSupported,
      canvas2dSupported: typeof document !== 'undefined' || hasOffscreen,
      offscreenCanvasSupported: hasOffscreen,
      webWorkerSupported: hasWorker,
      maxTextureSize: intel.gpu.maxTextureSize || 4096,
      maxProcessingMegapixels: budget.maxProcessingMegapixels,
      denoiseRadius: budget.denoiseRadius,
      allowLocalContrast: budget.allowLocalContrast,
      allowWebGLPipeline: allowWebGL && budget.allowWebGLPipeline,
      likelySoftwareRenderer: intel.gpu.likelySoftwareRenderer,
      // Bundled locally inside public/mediapipe/models/ (offline HEAD probe is only same-origin)
      localFaceModelAvailable: typeof window !== 'undefined',
      localSegmenterAvailable: typeof window !== 'undefined',
      memoryBudgetMb: intel.availableMemoryMb ?? intel.totalMemoryMb ?? null,
      thermalStatus: intel.thermalStatus,
    };
    return cachedCapabilities;
  } catch {
    return getDefaultSyncCapabilities();
  }
}

export function clearImageProcessingCapabilitiesCache(): void {
  cachedCapabilities = null;
}
