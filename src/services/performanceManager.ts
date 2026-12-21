import type { PerformanceMode } from '../types';
import {
  getJsHeapUsedMb,
  inspectDeviceIntelligence,
} from './deviceIntelligence';
import type {
  AdaptiveProfileId,
  DeviceIntelligenceReport,
  ThermalLevel,
} from './deviceIntelligence';
import type { HarmonyOSGeneration } from './platform/harmonyosBridge';

export type PerformanceTier = 'high' | 'balanced' | 'low';

export interface NativeDeviceSnapshot {
  platform: 'android' | 'ios' | 'harmonyos' | 'web';
  harmonyosGeneration?: HarmonyOSGeneration;
  availableMemoryMb: number | null;
  totalMemoryMb: number | null;
  lowMemory: boolean;
  isLowRamDevice: boolean;
  cpuCores: number;
  thermalStatus: ThermalLevel;
  hasDepthSensor: boolean;
  hardwareAvcEncoder: boolean;
  hardwareHevcEncoder: boolean;
  hardwareVp9Encoder: boolean;
  hardwareVp8Encoder: boolean;
  encoderNames: string[];
  jsHeapUsedMb: number | null;
  manufacturer: string;
  model: string;
  osVersion: string;
  sdkInt: number | null;
  refreshRateHz: number | null;
  batteryLevelPct: number | null;
  batteryCharging: boolean | null;
  isPowerSaveMode: boolean;
  gpuRenderer: string | null;
  webgl2Supported: boolean;
  cameraHardwareLevel: string;
  recommendedProfile: AdaptiveProfileId;
}

export interface ProfileTransitionEvent {
  timestampMs: number;
  from: AdaptiveProfileId;
  to: AdaptiveProfileId;
  reason: string;
}

export interface DiagnosticErrorEvent {
  timestampMs: number;
  source: string;
  message: string;
}

export interface PerformanceBudget {
  profile: AdaptiveProfileId;
  /** Backward-compatible coarse tier alias */
  tier: PerformanceTier;
  mode: PerformanceMode;
  /** Max dimension for WebGL live preview (photo export remains up to maxExportDim!) */
  previewMaxDim: 540 | 720 | 960 | 1280;
  /** Max dimension for offscreen AR/portrait/beauty work canvas */
  previewWorkMaxDim: 540 | 720 | 960;
  /** Minimum interval between WebGL -> blurred background canvas blits */
  bgCanvasUpdateIntervalMs: number;
  /** Minimum interval between MediaPipe face-landmark inferences */
  arTrackingIntervalMs: number;
  /** Minimum interval between portrait segmentation inferences */
  portraitInferenceIntervalMs: number;
  /** Downscale factor for portrait blur buffer (lower = drastically faster on budget WebViews) */
  portraitBlurScale: number;
  allowPortraitBlur: boolean;
  allowHeavyOverlays: boolean;
  particleScale: number;
  /** Prefer hardware-accelerated H.264/AVC over potentially software VP9 */
  preferHardwareH264: boolean;
  targetRecordingTimesliceMs: number;
  recommendedVideoBitrateBps: number;
  maxRecordingFps: 30 | 60;
  maxBufferedRecordingBytes: number;
  memoryCleanupSuggested: boolean;
}

export interface PerformanceSnapshot {
  previewFps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  lastGpuSubmitMs: number;
  droppedFrames: number;
  recordingFps: number;
  cameraStartupMs: number | null;
  profile: AdaptiveProfileId;
  tier: PerformanceTier;
  mode: PerformanceMode;
  thermalStatus: ThermalLevel;
  memoryUsedMb: number | null;
  availableMemoryMb: number | null;
  totalMemoryMb: number | null;
  isPowerSaveMode: boolean;
  batteryLevelPct: number | null;
  hasDepthSensor: boolean;
  hardwareAvcEncoder: boolean;
  hardwareHevcEncoder: boolean;
  hardwareVp9Encoder: boolean;
  cpuCores: number;
  refreshRateHz: number | null;
  gpuRenderer: string | null;
  isRecording: boolean;
  recentTransitions: ProfileTransitionEvent[];
  recentErrors: DiagnosticErrorEvent[];
}

const PROFILE_ORDER: AdaptiveProfileId[] = ['entry', 'balanced', 'high', 'flagship'];

const DOWNGRADE_COOLDOWN_MS = 4500;
const UPGRADE_COOLDOWN_MS = 9000;
const MAX_FRAME_SAMPLES = 48;
const MAX_TRANSITIONS = 12;
const MAX_ERRORS = 20;

export { getJsHeapUsedMb };

function mapProfileToLegacyTier(profile: AdaptiveProfileId): PerformanceTier {
  if (profile === 'entry') return 'low';
  if (profile === 'balanced') return 'balanced';
  return 'high';
}

function reportToSnapshot(report: DeviceIntelligenceReport): NativeDeviceSnapshot {
  return {
    platform: report.platform,
    harmonyosGeneration: report.harmonyos?.generation,
    availableMemoryMb: report.availableMemoryMb,
    totalMemoryMb: report.totalMemoryMb,
    lowMemory: report.lowMemory,
    isLowRamDevice: report.isLowRamDevice,
    cpuCores: report.cpuCores,
    thermalStatus: report.thermalStatus,
    hasDepthSensor: report.hasDepthSensor,
    hardwareAvcEncoder: report.encoders.hardwareAvcEncoder,
    hardwareHevcEncoder: report.encoders.hardwareHevcEncoder,
    hardwareVp9Encoder: report.encoders.hardwareVp9Encoder,
    hardwareVp8Encoder: report.encoders.hardwareVp8Encoder,
    encoderNames: report.encoders.encoderNames,
    jsHeapUsedMb: report.jsHeapUsedMb,
    manufacturer: report.manufacturer,
    model: report.model,
    osVersion: report.osVersion,
    sdkInt: report.sdkInt,
    refreshRateHz: report.refreshRateHz,
    batteryLevelPct: report.batteryLevelPct,
    batteryCharging: report.batteryCharging,
    isPowerSaveMode: report.isPowerSaveMode,
    gpuRenderer: report.gpu.renderer,
    webgl2Supported: report.gpu.webgl2Supported,
    cameraHardwareLevel: report.cameraHardwareLevel,
    recommendedProfile: report.recommendedProfile,
  };
}

export async function queryNativeDeviceCapabilities(): Promise<NativeDeviceSnapshot> {
  const report = await inspectDeviceIntelligence();
  return reportToSnapshot(report);
}

/**
 * Centralized Adaptive Performance Engine (Phase 63831).
 * Extends the existing AdaptivePerformanceManager with:
 * - 4 dynamic internal profiles: entry | balanced | high | flagship
 * - Hysteresis & cooldown anti-oscillation protection
 * - Thermal, RAM pressure, battery, and real frame-time monitoring
 * - Diagnostics (P95 frame time, GPU submit time, camera startup time, error log)
 */
export class AdaptivePerformanceManager {
  private mode: PerformanceMode = 'auto';
  private profile: AdaptiveProfileId = 'balanced';
  private maxHardwareProfile: AdaptiveProfileId = 'flagship';
  private previewFps = 0;
  private avgFrameMs = 16.7;
  private lastGpuSubmitMs = 0;
  private droppedFrames = 0;
  private recordingFps = 0;
  private cameraStartupMs: number | null = null;
  private isRecording = false;
  private lastTickTs = 0;
  private frameCounter = 0;
  private fpsWindowStart = 0;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;
  private lastProfileChangeTs = 0;
  private memoryCleanupSuggested = false;

  // Fixed-size circular sample ring buffer (zero per-frame array churn)
  private frameSamples = new Float32Array(MAX_FRAME_SAMPLES);
  private sampleIndex = 0;
  private sampleCount = 0;

  private transitions: ProfileTransitionEvent[] = [];
  private errorLog: DiagnosticErrorEvent[] = [];
  private intelligence: DeviceIntelligenceReport | null = null;

  private deviceSnapshot: NativeDeviceSnapshot = {
    platform: 'web',
    totalMemoryMb: null,
    availableMemoryMb: null,
    lowMemory: false,
    isLowRamDevice: false,
    cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
    thermalStatus: 'unknown',
    hasDepthSensor: false,
    hardwareAvcEncoder: false,
    hardwareHevcEncoder: false,
    hardwareVp9Encoder: false,
    hardwareVp8Encoder: false,
    encoderNames: [],
    jsHeapUsedMb: getJsHeapUsedMb(),
    manufacturer: '',
    model: '',
    osVersion: '',
    sdkInt: null,
    refreshRateHz: null,
    batteryLevelPct: null,
    batteryCharging: null,
    isPowerSaveMode: false,
    gpuRenderer: null,
    webgl2Supported: false,
    cameraHardwareLevel: 'unknown',
    recommendedProfile: 'balanced',
  };

  constructor(initialMode: PerformanceMode = 'auto') {
    this.mode = initialMode;
    this.profile = this.computeInitialProfile(initialMode);
  }

  private computeInitialProfile(mode: PerformanceMode): AdaptiveProfileId {
    if (mode === 'quality') return 'flagship';
    if (mode === 'performance') return 'entry';
    if (mode === 'balanced') return 'balanced';
    if (this.intelligence) {
      return this.intelligence.recommendedProfile;
    }
    const cores = this.deviceSnapshot.cpuCores;
    const totalMb = this.deviceSnapshot.totalMemoryMb;
    if (
      this.deviceSnapshot.lowMemory ||
      this.deviceSnapshot.isLowRamDevice ||
      (totalMb !== null && totalMb < 4250) ||
      cores <= 4
    ) {
      return 'entry';
    }
    if (cores >= 8 && (totalMb === null || totalMb >= 8000)) {
      return 'high';
    }
    return 'balanced';
  }

  private transitionProfile(next: AdaptiveProfileId, reason: string, nowMs = Date.now()): void {
    if (next === this.profile) return;
    const prev = this.profile;
    this.profile = next;
    this.lastProfileChangeTs = nowMs;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.transitions.unshift({ timestampMs: nowMs, from: prev, to: next, reason });
    if (this.transitions.length > MAX_TRANSITIONS) {
      this.transitions.length = MAX_TRANSITIONS;
    }
  }

  public setMode(mode: PerformanceMode): void {
    this.mode = mode;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.memoryCleanupSuggested = false;
    const target = this.computeInitialProfile(mode);
    this.transitionProfile(target, `mode-${mode}`);
  }

  public getMode(): PerformanceMode {
    return this.mode;
  }

  public getProfile(): AdaptiveProfileId {
    return this.profile;
  }

  public setRecording(recording: boolean): void {
    this.isRecording = recording;
    if (!recording) {
      this.recordingFps = 0;
    }
  }

  public setRecordingFps(fps: number): void {
    this.recordingFps = Math.max(0, Math.round(fps * 10) / 10);
  }

  public recordCameraStartupMs(durationMs: number): void {
    if (Number.isFinite(durationMs) && durationMs >= 0 && durationMs < 60_000) {
      this.cameraStartupMs = Math.round(durationMs);
    }
  }

  public recordError(source: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.errorLog.unshift({
      timestampMs: Date.now(),
      source,
      message: message.slice(0, 180),
    });
    if (this.errorLog.length > MAX_ERRORS) {
      this.errorLog.length = MAX_ERRORS;
    }
  }

  public consumeMemoryCleanupSuggestion(): boolean {
    if (!this.memoryCleanupSuggested) return false;
    this.memoryCleanupSuggested = false;
    return true;
  }

  public getDeviceIntelligence(): DeviceIntelligenceReport | null {
    return this.intelligence;
  }

  public async refreshDeviceCapabilities(): Promise<NativeDeviceSnapshot> {
    const report = await inspectDeviceIntelligence();
    this.intelligence = report;
    this.deviceSnapshot = reportToSnapshot(report);
    // Do not auto-upgrade past what the hardware baseline justifies on thermal/memory limits
    this.maxHardwareProfile = report.gpu.likelySoftwareRenderer
      ? 'entry'
      : report.gpu.likelyEntryGpu || report.isLowRamDevice
        ? 'balanced'
        : 'flagship';

    if (this.mode === 'auto') {
      const thermal = this.deviceSnapshot.thermalStatus;
      const lowBat =
        this.deviceSnapshot.batteryLevelPct !== null &&
        this.deviceSnapshot.batteryLevelPct <= 15 &&
        this.deviceSnapshot.batteryCharging === false;

      if (thermal === 'severe' || thermal === 'critical') {
        this.memoryCleanupSuggested = true;
        this.transitionProfile('entry', `thermal-${thermal}`);
      } else if (
        this.deviceSnapshot.lowMemory ||
        this.deviceSnapshot.isLowRamDevice ||
        (this.deviceSnapshot.availableMemoryMb !== null &&
          this.deviceSnapshot.availableMemoryMb < 450)
      ) {
        this.memoryCleanupSuggested = true;
        this.transitionProfile('entry', 'memory-pressure');
      } else if (this.deviceSnapshot.isPowerSaveMode || lowBat) {
        if (PROFILE_ORDER.indexOf(this.profile) > PROFILE_ORDER.indexOf('balanced')) {
          this.transitionProfile('balanced', lowBat ? 'low-battery' : 'power-save');
        }
      } else if (thermal === 'moderate') {
        if (PROFILE_ORDER.indexOf(this.profile) > PROFILE_ORDER.indexOf('balanced')) {
          this.transitionProfile('balanced', 'thermal-moderate');
        }
      } else if (this.lastProfileChangeTs === 0) {
        this.transitionProfile(report.recommendedProfile, 'initial-hardware-probe');
      }
    }

    return this.deviceSnapshot;
  }

  public recordFrame(nowMs: number, renderWorkMs: number, gpuSubmitMs?: number): void {
    if (this.lastTickTs > 0) {
      const delta = nowMs - this.lastTickTs;
      if (delta > 48 && delta < 1200) {
        this.droppedFrames += Math.max(1, Math.floor(delta / 33.3) - 1);
      }
    }
    this.lastTickTs = nowMs;

    if (renderWorkMs > 0 && renderWorkMs < 500) {
      this.avgFrameMs = this.avgFrameMs * 0.88 + renderWorkMs * 0.12;
      this.frameSamples[this.sampleIndex] = renderWorkMs;
      this.sampleIndex = (this.sampleIndex + 1) % MAX_FRAME_SAMPLES;
      if (this.sampleCount < MAX_FRAME_SAMPLES) this.sampleCount += 1;
    }

    if (typeof gpuSubmitMs === 'number' && gpuSubmitMs >= 0 && gpuSubmitMs < 500) {
      this.lastGpuSubmitMs = this.lastGpuSubmitMs * 0.82 + gpuSubmitMs * 0.18;
    }

    if (this.fpsWindowStart === 0) {
      this.fpsWindowStart = nowMs;
    }
    this.frameCounter += 1;
    const elapsed = nowMs - this.fpsWindowStart;
    if (elapsed >= 750) {
      const measured = (this.frameCounter * 1000) / elapsed;
      this.previewFps =
        this.previewFps === 0 ? measured : this.previewFps * 0.65 + measured * 0.35;
      this.frameCounter = 0;
      this.fpsWindowStart = nowMs;

      if (this.mode === 'auto') {
        this.adaptProfile(measured, Date.now());
      }
    }
  }

  private adaptProfile(measuredFps: number, wallNowMs: number): void {
    const thermal = this.deviceSnapshot.thermalStatus;
    if (thermal === 'severe' || thermal === 'critical') {
      this.memoryCleanupSuggested = true;
      this.transitionProfile('entry', `thermal-${thermal}`, wallNowMs);
      return;
    }

    const lowThreshold = this.isRecording ? 23 : 20;
    const highThreshold = this.isRecording ? 28.5 : 44;
    const timeSinceChange = wallNowMs - this.lastProfileChangeTs;
    const curIdx = PROFILE_ORDER.indexOf(this.profile);
    const maxIdx = PROFILE_ORDER.indexOf(this.maxHardwareProfile);

    if (measuredFps < lowThreshold || this.avgFrameMs > 38) {
      this.lowFpsStreak += 1;
      this.highFpsStreak = 0;
      if (this.lowFpsStreak >= 2 && curIdx > 0 && timeSinceChange >= DOWNGRADE_COOLDOWN_MS) {
        const next = PROFILE_ORDER[curIdx - 1];
        if (next === 'entry') this.memoryCleanupSuggested = true;
        this.transitionProfile(next, `low-fps(${Math.round(measuredFps)})`, wallNowMs);
      }
    } else if (
      measuredFps >= highThreshold &&
      this.avgFrameMs < 20 &&
      thermal !== 'moderate' &&
      !this.deviceSnapshot.lowMemory &&
      !this.deviceSnapshot.isPowerSaveMode
    ) {
      this.highFpsStreak += 1;
      this.lowFpsStreak = 0;
      const allowUpgradeDuringRec = !this.isRecording || curIdx < 1;
      if (
        allowUpgradeDuringRec &&
        this.highFpsStreak >= 6 &&
        curIdx < maxIdx &&
        timeSinceChange >= UPGRADE_COOLDOWN_MS
      ) {
        const next = PROFILE_ORDER[curIdx + 1];
        this.transitionProfile(next, `recovery(${Math.round(measuredFps)})`, wallNowMs);
      }
    } else {
      this.lowFpsStreak = 0;
      this.highFpsStreak = 0;
    }
  }

  private computeP95FrameMs(): number {
    if (this.sampleCount === 0) return 0;
    const copy = Array.from(this.frameSamples.subarray(0, this.sampleCount));
    copy.sort((a, b) => a - b);
    const idx = Math.min(copy.length - 1, Math.floor(copy.length * 0.95));
    return Math.round(copy[idx] * 10) / 10;
  }

  public getBudget(): PerformanceBudget {
    const profile = this.profile;
    const tier = mapProfileToLegacyTier(profile);
    const preferHardwareH264 =
      this.intelligence?.encoders.preferHardwareH264 ??
      (this.deviceSnapshot.platform !== 'web' && !this.deviceSnapshot.hardwareVp9Encoder);

    if (profile === 'flagship') {
      return {
        profile,
        tier,
        mode: this.mode,
        previewMaxDim: this.isRecording ? 960 : 1280,
        previewWorkMaxDim: this.isRecording ? 720 : 960,
        bgCanvasUpdateIntervalMs: 75,
        arTrackingIntervalMs: this.isRecording ? 42 : 33,
        portraitInferenceIntervalMs: this.isRecording ? 50 : 40,
        portraitBlurScale: 0.5,
        allowPortraitBlur: true,
        allowHeavyOverlays: true,
        particleScale: 1,
        preferHardwareH264,
        targetRecordingTimesliceMs: 1000,
        recommendedVideoBitrateBps: 10_000_000,
        maxRecordingFps: 60,
        maxBufferedRecordingBytes: 220 * 1024 * 1024,
        memoryCleanupSuggested: this.memoryCleanupSuggested,
      };
    }

    if (profile === 'high') {
      return {
        profile,
        tier,
        mode: this.mode,
        previewMaxDim: this.isRecording ? 960 : 1280,
        previewWorkMaxDim: this.isRecording ? 720 : 960,
        bgCanvasUpdateIntervalMs: 110,
        arTrackingIntervalMs: this.isRecording ? 50 : 38,
        portraitInferenceIntervalMs: this.isRecording ? 65 : 50,
        portraitBlurScale: 0.45,
        allowPortraitBlur: true,
        allowHeavyOverlays: true,
        particleScale: 0.85,
        preferHardwareH264,
        targetRecordingTimesliceMs: 1000,
        recommendedVideoBitrateBps: 7_500_000,
        maxRecordingFps: 60,
        maxBufferedRecordingBytes: 180 * 1024 * 1024,
        memoryCleanupSuggested: this.memoryCleanupSuggested,
      };
    }

    if (profile === 'balanced') {
      return {
        profile,
        tier,
        mode: this.mode,
        previewMaxDim: 720,
        previewWorkMaxDim: 720,
        bgCanvasUpdateIntervalMs: 180,
        arTrackingIntervalMs: this.isRecording ? 70 : 55,
        portraitInferenceIntervalMs: this.isRecording ? 90 : 75,
        portraitBlurScale: 0.35,
        allowPortraitBlur: true,
        allowHeavyOverlays: true,
        particleScale: 0.65,
        preferHardwareH264,
        targetRecordingTimesliceMs: 1000,
        recommendedVideoBitrateBps: 4_800_000,
        maxRecordingFps: 30,
        maxBufferedRecordingBytes: 140 * 1024 * 1024,
        memoryCleanupSuggested: this.memoryCleanupSuggested,
      };
    }

    // entry (Entry-Level: e.g., budget Android / Galaxy A05 class, low RAM, or thermal throttle)
    return {
      profile,
      tier,
      mode: this.mode,
      previewMaxDim: this.isRecording ? 540 : 720,
      previewWorkMaxDim: 540,
      bgCanvasUpdateIntervalMs: 260,
      arTrackingIntervalMs: this.isRecording ? 120 : 90,
      portraitInferenceIntervalMs: 140,
      portraitBlurScale: 0.25,
      allowPortraitBlur: !this.isRecording,
      allowHeavyOverlays: false,
      particleScale: 0.35,
      preferHardwareH264: true,
      targetRecordingTimesliceMs: 1500,
      recommendedVideoBitrateBps: 2_800_000,
      maxRecordingFps: 30,
      maxBufferedRecordingBytes: 96 * 1024 * 1024,
      memoryCleanupSuggested: this.memoryCleanupSuggested,
    };
  }

  public resetCounters(): void {
    this.droppedFrames = 0;
    this.lastTickTs = 0;
    this.frameCounter = 0;
    this.fpsWindowStart = 0;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.sampleIndex = 0;
    this.sampleCount = 0;
  }

  public getSnapshot(): PerformanceSnapshot {
    return {
      previewFps: Math.round(this.previewFps),
      avgFrameMs: Math.round(this.avgFrameMs * 10) / 10,
      p95FrameMs: this.computeP95FrameMs(),
      lastGpuSubmitMs: Math.round(this.lastGpuSubmitMs * 10) / 10,
      droppedFrames: this.droppedFrames,
      recordingFps: Math.round(this.recordingFps),
      cameraStartupMs: this.cameraStartupMs,
      profile: this.profile,
      tier: mapProfileToLegacyTier(this.profile),
      mode: this.mode,
      thermalStatus: this.deviceSnapshot.thermalStatus,
      memoryUsedMb: getJsHeapUsedMb(),
      availableMemoryMb: this.deviceSnapshot.availableMemoryMb,
      totalMemoryMb: this.deviceSnapshot.totalMemoryMb,
      isPowerSaveMode: this.deviceSnapshot.isPowerSaveMode,
      batteryLevelPct: this.deviceSnapshot.batteryLevelPct,
      hasDepthSensor: this.deviceSnapshot.hasDepthSensor,
      hardwareAvcEncoder: this.deviceSnapshot.hardwareAvcEncoder,
      hardwareHevcEncoder: this.deviceSnapshot.hardwareHevcEncoder,
      hardwareVp9Encoder: this.deviceSnapshot.hardwareVp9Encoder,
      cpuCores: this.deviceSnapshot.cpuCores,
      refreshRateHz: this.deviceSnapshot.refreshRateHz,
      gpuRenderer: this.deviceSnapshot.gpuRenderer,
      isRecording: this.isRecording,
      recentTransitions: [...this.transitions],
      recentErrors: [...this.errorLog],
    };
  }
}
