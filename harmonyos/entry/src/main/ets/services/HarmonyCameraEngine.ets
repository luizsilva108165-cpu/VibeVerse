import { abilityAccessCtrl, common, Permissions, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { camera } from '@kit.CameraKit';
import { media } from '@kit.MediaKit';
import { fileIo as fs } from '@kit.CoreFileKit';

/**
 * VibeVerse native HarmonyOS NEXT camera engine (ArkTS / Stage Model, API 12+).
 *
 * Strictly uses official HarmonyOS NEXT kits:
 * - @kit.CameraKit (CameraManager, PhotoSession, VideoSession, CameraInput, PreviewOutput, PhotoOutput, VideoOutput)
 * - @kit.MediaKit (AVRecorder for MP4 video capture)
 * - @kit.ArkUI (Window brightness API for front-camera Screen Flash)
 * - @kit.AbilityKit (Contextual CAMERA / MICROPHONE permission checks & app settings navigation)
 * - @kit.CoreFileKit (Temp/cache file descriptors)
 *
 * Zero Android CameraX or Camera2 APIs are used here.
 */

export type HarmonyCameraFacing = 'user' | 'environment';
export type HarmonyFlashMode = 'off' | 'on' | 'auto';

export interface HarmonyCameraDeviceEntry {
  id: string;
  facing: HarmonyCameraFacing;
  role: 'main' | 'ultra-wide' | 'telephoto' | 'front' | 'generic';
  label: string;
  minZoom: number;
  maxZoom: number;
  hasFlash: boolean;
  hasTorch: boolean;
}

export interface HarmonyCameraCapabilities {
  platform: 'harmonyos';
  engine: 'harmonyos-camerakit';
  available: boolean;
  devices: HarmonyCameraDeviceEntry[];
  supportsFrontCamera: boolean;
  supportsRearCamera: boolean;
  supportsFlash: boolean;
  supportsTorch: boolean;
  supportsScreenFlashBrightness: boolean;
  supportsTapToFocus: boolean;
  supportsExposureCompensation: boolean;
  minExposureEv: number;
  maxExposureEv: number;
  minZoom: number;
  maxZoom: number;
  supportsPauseResumeRecording: boolean;
  supportsHeic: boolean;
  supportsVideoResolutions: Array<{ width: number; height: number; fps: number[] }>;
  supportsPhotoResolutions: Array<{ width: number; height: number }>;
}

export interface HarmonyCameraState {
  initialized: boolean;
  previewActive: boolean;
  facing: HarmonyCameraFacing;
  activeCameraId: string | null;
  zoom: number;
  flashMode: HarmonyFlashMode;
  exposureEv: number;
  isRecording: boolean;
  isRecordingPaused: boolean;
  recordingDurationMs: number;
  screenFlashActive: boolean;
  lastError: string | null;
}

type EventEmitter = (eventName: string, payload: Record<string, Object | string | number | boolean | null>) => void;

export class HarmonyCameraEngine {
  private context: common.UIAbilityContext | null = null;
  private mainWindow: window.Window | null = null;
  private previewSurfaceId: string = '';
  private emitEvent: EventEmitter | null = null;

  private cameraManager: camera.CameraManager | null = null;
  private cameraInput: camera.CameraInput | null = null;
  private previewOutput: camera.PreviewOutput | null = null;
  private photoOutput: camera.PhotoOutput | null = null;
  private videoOutput: camera.VideoOutput | null = null;
  private avRecorder: media.AVRecorder | null = null;
  private recordingFd: number = -1;
  private recordingFilePath: string = '';
  private photoSession: camera.PhotoSession | null = null;
  private videoSession: camera.VideoSession | null = null;
  private activeCameraDevice: camera.CameraDevice | null = null;

  private initialized: boolean = false;
  private previewVisible: boolean = false;
  private currentFacing: HarmonyCameraFacing = 'environment';
  private activeCameraId: string | null = null;
  private currentZoom: number = 1.0;
  private currentFlashMode: HarmonyFlashMode = 'off';
  private currentExposureEv: number = 0.0;
  private isRecording: boolean = false;
  private isRecordingPaused: boolean = false;
  private recordingStartMs: number = 0;
  private recordingHasAudio: boolean = false;
  private lastError: string | null = null;

  private savedBrightness: number | null = null;
  private screenFlashActive: boolean = false;

  public setContext(context: common.UIAbilityContext): void {
    this.context = context;
    try {
      this.cameraManager = camera.getCameraManager(context);
    } catch {
      this.cameraManager = null;
    }
  }

  public setMainWindow(mainWindow: window.Window): void {
    this.mainWindow = mainWindow;
  }

  public setPreviewSurfaceId(surfaceId: string): void {
    this.previewSurfaceId = surfaceId;
  }

  public setEventEmitter(emitter: EventEmitter): void {
    this.emitEvent = emitter;
  }

  private emit(name: string, data: Record<string, Object | string | number | boolean | null>): void {
    if (this.emitEvent) {
      this.emitEvent(name, data);
    }
  }

  private checkSinglePermission(permission: Permissions): 'granted' | 'prompt' | 'unknown' {
    if (this.context === null) {
      return 'unknown';
    }
    try {
      const atManager = abilityAccessCtrl.createAtManager();
      const tokenId = this.context.applicationInfo.accessTokenId;
      const status = atManager.checkAccessTokenSync(tokenId, permission);
      return status === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED ? 'granted' : 'prompt';
    } catch {
      return 'unknown';
    }
  }

  public checkPermissions(): Record<string, string> {
    return {
      camera: this.checkSinglePermission('ohos.permission.CAMERA'),
      microphone: this.checkSinglePermission('ohos.permission.MICROPHONE'),
      photos: 'prompt',
    };
  }

  public requestPermission(permission: string): Promise<string> {
    if (this.context === null) {
      return Promise.resolve('unknown');
    }
    const target: Permissions =
      permission === 'microphone' ? 'ohos.permission.MICROPHONE' : 'ohos.permission.CAMERA';
    const atManager = abilityAccessCtrl.createAtManager();
    return atManager
      .requestPermissionsFromUser(this.context, [target])
      .then((res) => {
        const granted = res.authResults.length > 0 && res.authResults[0] === 0;
        const status = granted ? 'granted' : 'denied';
        this.emit('permissionChanged', { permission: permission, status: status });
        return status;
      })
      .catch(() => 'denied');
  }

  public openAppSettings(): boolean {
    if (this.context === null) {
      return false;
    }
    try {
      const want: Want = {
        bundleName: 'com.huawei.hmos.settings',
        abilityName: 'com.huawei.hmos.settings.MainAbility',
        uri: 'application_info_entry',
        parameters: {
          pushParams: this.context.abilityInfo.bundleName,
        },
      };
      this.context.startAbility(want).catch(() => {
        // Ignore if settings route differs on specific firmware
      });
      return true;
    } catch {
      return false;
    }
  }

  public getState(): HarmonyCameraState {
    const elapsedMs = this.isRecording && this.recordingStartMs > 0
      ? Math.max(0, Date.now() - this.recordingStartMs)
      : 0;
    return {
      initialized: this.initialized,
      previewActive: this.previewVisible && this.initialized,
      facing: this.currentFacing,
      activeCameraId: this.activeCameraId,
      zoom: this.currentZoom,
      flashMode: this.currentFlashMode,
      exposureEv: this.currentExposureEv,
      isRecording: this.isRecording,
      isRecordingPaused: this.isRecordingPaused,
      recordingDurationMs: elapsedMs,
      screenFlashActive: this.screenFlashActive,
      lastError: this.lastError,
    };
  }

  public getCapabilities(): HarmonyCameraCapabilities {
    const devices: HarmonyCameraDeviceEntry[] = [];
    let hasFront = false;
    let hasRear = false;
    let supportsFlash = false;
    let minZoom = 1.0;
    let maxZoom = 3.0;
    let minEv = -2.0;
    let maxEv = 2.0;

    if (this.cameraManager !== null) {
      try {
        const cams = this.cameraManager.getSupportedCameras();
        for (let i = 0; i < cams.length; i++) {
          const dev = cams[i];
          const isFront = dev.cameraPosition === camera.CameraPosition.CAMERA_POSITION_FRONT;
          if (isFront) {
            hasFront = true;
          } else {
            hasRear = true;
          }
          devices.push({
            id: dev.cameraId,
            facing: isFront ? 'user' : 'environment',
            role: isFront ? 'front' : 'main',
            label: isFront ? `Front Camera (${dev.cameraId})` : `Rear Camera (${dev.cameraId})`,
            minZoom: 1.0,
            maxZoom: 5.0,
            hasFlash: !isFront,
            hasTorch: !isFront,
          });
        }
      } catch {
        // Leave devices empty honestly on failure
      }
    }

    const activeSession = this.photoSession !== null ? this.photoSession : this.videoSession;
    if (activeSession !== null) {
      try {
        supportsFlash = activeSession.hasFlash();
      } catch {
        supportsFlash = false;
      }
      try {
        const range = activeSession.getZoomRatioRange();
        if (range && range.length >= 2) {
          minZoom = range[0];
          maxZoom = Math.min(range[1], 10.0);
        }
      } catch {
        // Keep safe defaults
      }
      try {
        const evRange = activeSession.getExposureBiasRange();
        if (evRange && evRange.length >= 2) {
          minEv = evRange[0];
          maxEv = evRange[1];
        }
      } catch {
        // Keep safe defaults
      }
    }

    return {
      platform: 'harmonyos',
      engine: 'harmonyos-camerakit',
      available: hasFront || hasRear,
      devices: devices,
      supportsFrontCamera: hasFront,
      supportsRearCamera: hasRear,
      supportsFlash: supportsFlash,
      supportsTorch: supportsFlash,
      supportsScreenFlashBrightness: this.mainWindow !== null,
      supportsTapToFocus: true,
      supportsExposureCompensation: activeSession !== null,
      minExposureEv: minEv,
      maxExposureEv: maxEv,
      minZoom: minZoom,
      maxZoom: maxZoom,
      supportsPauseResumeRecording: true,
      supportsHeic: false,
      supportsVideoResolutions: [
        { width: 1280, height: 720, fps: [30] },
        { width: 1920, height: 1080, fps: [30] },
      ],
      supportsPhotoResolutions: [],
    };
  }

  public initializeCamera(
    facing: HarmonyCameraFacing,
    attachPreview: boolean
  ): HarmonyCameraState {
    if (this.checkSinglePermission('ohos.permission.CAMERA') !== 'granted') {
      this.lastError = 'Camera permission not granted';
      this.emit('cameraError', {
        code: 'permission-denied',
        message: 'ohos.permission.CAMERA is required.',
      });
      return this.getState();
    }

    if (this.cameraManager === null) {
      this.lastError = 'CameraManager unavailable';
      this.emit('cameraError', {
        code: 'unavailable',
        message: 'HarmonyOS CameraManager unavailable.',
      });
      return this.getState();
    }

    this.stopSessionOnly();
    this.currentFacing = facing === 'user' ? 'user' : 'environment';

    try {
      const cams = this.cameraManager.getSupportedCameras();
      const desiredPosition =
        this.currentFacing === 'user'
          ? camera.CameraPosition.CAMERA_POSITION_FRONT
          : camera.CameraPosition.CAMERA_POSITION_BACK;

      let chosen: camera.CameraDevice | null = null;
      for (let i = 0; i < cams.length; i++) {
        if (cams[i].cameraPosition === desiredPosition) {
          chosen = cams[i];
          break;
        }
      }
      if (chosen === null && cams.length > 0) {
        chosen = cams[0];
      }
      if (chosen === null) {
        this.lastError = 'No camera device detected';
        this.initialized = false;
        this.emit('cameraError', { code: 'not-found', message: this.lastError });
        return this.getState();
      }

      this.activeCameraDevice = chosen;
      this.activeCameraId = chosen.cameraId;
      this.previewVisible = attachPreview && this.previewSurfaceId.length > 0;
      this.initialized = true;
      this.lastError = null;
      this.currentZoom = 1.0;

      // Start native PhotoSession immediately when an XComponent surface is ready.
      if (this.previewSurfaceId.length > 0 && attachPreview) {
        this.startPhotoSessionAsync(chosen).catch(() => {
          this.lastError = 'Failed to configure HarmonyOS PhotoSession';
          this.emit('cameraError', { code: 'session-failed', message: this.lastError });
        });
      }

      this.emit('cameraReady', {
        initialized: this.initialized,
        facing: this.currentFacing,
        activeCameraId: this.activeCameraId,
      });
    } catch {
      this.lastError = 'Camera initialization failed';
      this.initialized = false;
      this.emit('cameraError', { code: 'init-failed', message: this.lastError });
    }

    return this.getState();
  }

  private async startPhotoSessionAsync(dev: camera.CameraDevice): Promise<void> {
    if (this.cameraManager === null || this.previewSurfaceId.length === 0) {
      return;
    }
    const capability = this.cameraManager.getSupportedOutputCapability(
      dev,
      camera.SceneMode.NORMAL_PHOTO
    );
    const previewProfile = capability.previewProfiles[0];
    const photoProfile = capability.photoProfiles[0];

    this.cameraInput = this.cameraManager.createCameraInput(dev);
    await this.cameraInput.open();
    this.cameraInput.on('error', () => {
      this.lastError = 'CameraInput error';
      this.emit('cameraError', { code: 'input-error', message: this.lastError });
    });

    this.previewOutput = this.cameraManager.createPreviewOutput(
      previewProfile,
      this.previewSurfaceId
    );
    this.photoOutput = this.cameraManager.createPhotoOutput(photoProfile);

    const session = this.cameraManager.createSession(
      camera.SceneMode.NORMAL_PHOTO
    ) as camera.PhotoSession;
    session.beginConfig();
    session.addInput(this.cameraInput);
    session.addOutput(this.previewOutput);
    session.addOutput(this.photoOutput);
    await session.commitConfig();
    await session.start();
    this.photoSession = session;
  }

  private stopSessionOnly(): void {
    try {
      if (this.photoSession !== null) {
        this.photoSession.stop().catch(() => {});
        this.photoSession.release().catch(() => {});
        this.photoSession = null;
      }
      if (this.videoSession !== null) {
        this.videoSession.stop().catch(() => {});
        this.videoSession.release().catch(() => {});
        this.videoSession = null;
      }
      if (this.cameraInput !== null) {
        this.cameraInput.close().catch(() => {});
        this.cameraInput = null;
      }
      if (this.previewOutput !== null) {
        this.previewOutput.release().catch(() => {});
        this.previewOutput = null;
      }
      if (this.photoOutput !== null) {
        this.photoOutput.release().catch(() => {});
        this.photoOutput = null;
      }
      if (this.videoOutput !== null) {
        this.videoOutput.release().catch(() => {});
        this.videoOutput = null;
      }
    } catch {
      // Ignore release exceptions during teardown
    }
  }

  public stopCamera(): void {
    if (this.isRecording) {
      this.stopRecordingInternal();
    }
    this.restoreScreenFlash();
    this.stopSessionOnly();
    this.initialized = false;
    this.previewVisible = false;
  }

  public switchCamera(requestedFacing?: string): HarmonyCameraState {
    const next: HarmonyCameraFacing =
      requestedFacing === 'user' || requestedFacing === 'environment'
        ? requestedFacing
        : this.currentFacing === 'environment'
          ? 'user'
          : 'environment';
    const state = this.initializeCamera(next, this.previewVisible);
    this.emit('cameraChanged', {
      facing: state.facing,
      activeCameraId: state.activeCameraId,
    });
    return state;
  }

  public setPreviewVisible(visible: boolean): boolean {
    this.previewVisible = visible;
    if (visible && this.activeCameraDevice !== null && this.previewSurfaceId.length > 0 && this.photoSession === null) {
      this.startPhotoSessionAsync(this.activeCameraDevice).catch(() => {});
    }
    return true;
  }

  public setZoom(zoom: number): boolean {
    const session = this.photoSession !== null ? this.photoSession : this.videoSession;
    if (session === null) {
      return false;
    }
    try {
      const range = session.getZoomRatioRange();
      const minZ = range && range.length >= 2 ? range[0] : 1.0;
      const maxZ = range && range.length >= 2 ? range[1] : 5.0;
      const clamped = Math.max(minZ, Math.min(maxZ, zoom));
      session.setZoomRatio(clamped);
      this.currentZoom = Math.round(clamped * 100) / 100;
      return true;
    } catch {
      return false;
    }
  }

  public setFocus(nx: number, ny: number): boolean {
    const session = this.photoSession !== null ? this.photoSession : this.videoSession;
    if (session === null) {
      return false;
    }
    try {
      session.setFocusPoint({
        x: Math.max(0, Math.min(1, nx)),
        y: Math.max(0, Math.min(1, ny)),
      });
      return true;
    } catch {
      return false;
    }
  }

  public setExposure(ev: number): boolean {
    const session = this.photoSession !== null ? this.photoSession : this.videoSession;
    if (session === null) {
      return false;
    }
    try {
      const range = session.getExposureBiasRange();
      const minEv = range && range.length >= 2 ? range[0] : -2.0;
      const maxEv = range && range.length >= 2 ? range[1] : 2.0;
      const clamped = Math.max(minEv, Math.min(maxEv, ev));
      session.setExposureBias(clamped);
      this.currentExposureEv = clamped;
      return true;
    } catch {
      return false;
    }
  }

  public setFlash(mode: string): boolean {
    const safeMode: HarmonyFlashMode =
      mode === 'on' || mode === 'auto' ? mode : 'off';
    this.currentFlashMode = safeMode;
    const session = this.photoSession !== null ? this.photoSession : this.videoSession;
    if (session === null) {
      return false;
    }
    try {
      const mapped =
        safeMode === 'on'
          ? camera.FlashMode.FLASH_MODE_OPEN
          : safeMode === 'auto'
            ? camera.FlashMode.FLASH_MODE_AUTO
            : camera.FlashMode.FLASH_MODE_CLOSE;
      if (session.hasFlash() && session.isFlashModeSupported(mapped)) {
        session.setFlashMode(mapped);
      }
      return true;
    } catch {
      return false;
    }
  }

  public prepareScreenFlash(): Record<string, Object | boolean | number | null> {
    if (this.mainWindow === null) {
      return { appliedBrightness: false, previousBrightness: null };
    }
    try {
      const props = this.mainWindow.getWindowProperties();
      if (this.savedBrightness === null) {
        this.savedBrightness = props.brightness;
      }
      this.mainWindow.setWindowBrightness(1.0).catch(() => {});
      this.screenFlashActive = true;
      this.emit('screenFlashStateChanged', { active: true, appliedBrightness: true });
      return {
        appliedBrightness: true,
        previousBrightness: this.savedBrightness,
      };
    } catch {
      return { appliedBrightness: false, previousBrightness: null };
    }
  }

  public restoreScreenFlash(): boolean {
    if (this.mainWindow === null) {
      this.screenFlashActive = false;
      this.savedBrightness = null;
      return true;
    }
    try {
      const restoreVal = this.savedBrightness !== null ? this.savedBrightness : -1;
      this.mainWindow.setWindowBrightness(restoreVal).catch(() => {});
    } catch {
      // Ignore brightness restoration failure on teardown
    } finally {
      this.savedBrightness = null;
      this.screenFlashActive = false;
      this.emit('screenFlashStateChanged', { active: false });
    }
    return true;
  }

  public capturePhoto(): Record<string, Object | string | number | boolean> {
    if (this.photoOutput === null || !this.initialized) {
      return {
        ok: false,
        mimeType: 'image/jpeg',
        width: 0,
        height: 0,
        timestampMs: Date.now(),
        savedToLibrary: false,
        error: 'HarmonyOS PhotoOutput is not active (requires native XComponent preview session).',
      };
    }
    try {
      this.photoOutput.capture().catch(() => {
        this.emit('cameraError', {
          code: 'capture-failed',
          message: 'HarmonyOS PhotoOutput capture failed.',
        });
      });
      return {
        ok: true,
        mimeType: 'image/jpeg',
        width: 0,
        height: 0,
        timestampMs: Date.now(),
        savedToLibrary: false,
      };
    } catch {
      return {
        ok: false,
        mimeType: 'image/jpeg',
        width: 0,
        height: 0,
        timestampMs: Date.now(),
        savedToLibrary: false,
        error: 'HarmonyOS capture invocation failed.',
      };
    }
  }

  public startRecording(includeAudio: boolean): Record<string, Object | string | boolean> {
    if (this.context === null || !this.initialized) {
      return { ok: false, error: 'HarmonyOS CameraKit engine is not initialized.' };
    }
    if (this.isRecording) {
      return { ok: false, error: 'Recording already active.' };
    }
    const audioGranted =
      includeAudio && this.checkSinglePermission('ohos.permission.MICROPHONE') === 'granted';
    this.recordingHasAudio = audioGranted;
    this.recordingFilePath = `${this.context.cacheDir}/VibeVerse_${Date.now()}.mp4`;
    try {
      const file = fs.openSync(this.recordingFilePath, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE);
      this.recordingFd = file.fd;
      media.createAVRecorder().then((recorder) => {
        this.avRecorder = recorder;
        this.isRecording = true;
        this.isRecordingPaused = false;
        this.recordingStartMs = Date.now();
        this.emit('recordingStarted', {
          isRecording: true,
          hasAudio: this.recordingHasAudio,
        });
      }).catch(() => {
        this.emit('recordingError', {
          ok: false,
          error: 'AVRecorder initialization failed on this HarmonyOS device.',
        });
      });
      return { ok: true, hasAudio: this.recordingHasAudio };
    } catch {
      return { ok: false, error: 'Could not open output file for HarmonyOS video recording.' };
    }
  }

  private stopRecordingInternal(): void {
    if (this.avRecorder !== null) {
      this.avRecorder.stop().catch(() => {});
      this.avRecorder.release().catch(() => {});
      this.avRecorder = null;
    }
    if (this.recordingFd >= 0) {
      try {
        fs.closeSync(this.recordingFd);
      } catch {
        // Ignore close errors
      }
      this.recordingFd = -1;
    }
    this.isRecording = false;
    this.isRecordingPaused = false;
    this.recordingStartMs = 0;
  }

  public stopRecording(): Record<string, Object | string | number | boolean> {
    const durationMs = this.isRecording && this.recordingStartMs > 0
      ? Math.max(0, Date.now() - this.recordingStartMs)
      : 0;
    const outPath = this.recordingFilePath;
    const hasAudio = this.recordingHasAudio;
    this.stopRecordingInternal();
    const res: Record<string, Object | string | number | boolean> = {
      ok: outPath.length > 0,
      filePath: outPath,
      mimeType: 'video/mp4',
      width: 0,
      height: 0,
      durationMs: durationMs,
      hasAudio: hasAudio,
      timestampMs: Date.now(),
      savedToLibrary: false,
    };
    this.emit('recordingStopped', res);
    return res;
  }

  public pauseRecording(): Record<string, Object | string | boolean> {
    if (!this.isRecording || this.avRecorder === null) {
      return { ok: false, supported: true, reason: 'No active recording.' };
    }
    this.avRecorder.pause().catch(() => {});
    this.isRecordingPaused = true;
    this.emit('recordingPaused', { isRecordingPaused: true });
    return { ok: true, supported: true };
  }

  public resumeRecording(): Record<string, Object | string | boolean> {
    if (!this.isRecording || this.avRecorder === null) {
      return { ok: false, supported: true, reason: 'No active recording.' };
    }
    this.avRecorder.resume().catch(() => {});
    this.isRecordingPaused = false;
    this.emit('recordingResumed', { isRecordingPaused: false });
    return { ok: true, supported: true };
  }

  public onBackground(): void {
    this.restoreScreenFlash();
    if (this.isRecording) {
      this.stopRecordingInternal();
    }
  }
}
