import { HarmonyCameraEngine, HarmonyCameraFacing } from '../services/HarmonyCameraEngine';

export const VIBEVERSE_HARMONY_CAMERA_BRIDGE_NAME: string = 'VibeVerseHarmonyCameraBridge';

export const harmonyCameraEngine: HarmonyCameraEngine = new HarmonyCameraEngine();

/**
 * Scoped ArkWeb javaScriptProxy exposing HarmonyCameraEngine methods using JSON strings.
 */
export class VibeVerseCameraBridge {
  public initializeCamera(optionsJson: string): string {
    try {
      const parsed = JSON.parse(optionsJson) as Record<string, Object>;
      const facing: HarmonyCameraFacing =
        parsed.facing === 'user' ? 'user' : 'environment';
      const attachPreview = Boolean(parsed.attachPreviewBehindWebView);
      return JSON.stringify(harmonyCameraEngine.initializeCamera(facing, attachPreview));
    } catch {
      return JSON.stringify(harmonyCameraEngine.getState());
    }
  }

  public stopCamera(): string {
    harmonyCameraEngine.stopCamera();
    return JSON.stringify({ ok: true });
  }

  public switchCamera(facing: string): string {
    return JSON.stringify(harmonyCameraEngine.switchCamera(facing));
  }

  public capturePhoto(_optionsJson: string): string {
    return JSON.stringify(harmonyCameraEngine.capturePhoto());
  }

  public startRecording(optionsJson: string): string {
    try {
      const parsed = JSON.parse(optionsJson) as Record<string, Object>;
      return JSON.stringify(harmonyCameraEngine.startRecording(Boolean(parsed.includeAudio)));
    } catch {
      return JSON.stringify({ ok: false, error: 'Invalid startRecording payload.' });
    }
  }

  public stopRecording(): string {
    return JSON.stringify(harmonyCameraEngine.stopRecording());
  }

  public pauseRecording(): string {
    return JSON.stringify(harmonyCameraEngine.pauseRecording());
  }

  public resumeRecording(): string {
    return JSON.stringify(harmonyCameraEngine.resumeRecording());
  }

  public setZoom(zoom: number): string {
    return JSON.stringify({ ok: harmonyCameraEngine.setZoom(zoom) });
  }

  public setFocus(x: number, y: number): string {
    return JSON.stringify({ ok: harmonyCameraEngine.setFocus(x, y) });
  }

  public setExposure(ev: number): string {
    return JSON.stringify({ ok: harmonyCameraEngine.setExposure(ev) });
  }

  public setFlash(mode: string): string {
    return JSON.stringify({ ok: harmonyCameraEngine.setFlash(mode) });
  }

  public prepareScreenFlash(): string {
    return JSON.stringify(harmonyCameraEngine.prepareScreenFlash());
  }

  public restoreScreenFlash(): string {
    return JSON.stringify({ ok: harmonyCameraEngine.restoreScreenFlash() });
  }

  public setPreviewVisible(visible: boolean): string {
    return JSON.stringify({ ok: harmonyCameraEngine.setPreviewVisible(visible) });
  }

  public getCameraCapabilities(): string {
    return JSON.stringify(harmonyCameraEngine.getCapabilities());
  }

  public getCameraState(): string {
    return JSON.stringify(harmonyCameraEngine.getState());
  }

  public checkPermissions(): string {
    return JSON.stringify(harmonyCameraEngine.checkPermissions());
  }

  public requestPermission(permission: string): string {
    harmonyCameraEngine.requestPermission(permission).catch(() => {});
    return JSON.stringify({ status: 'prompt' });
  }

  public openAppSettings(): string {
    return JSON.stringify({ ok: harmonyCameraEngine.openAppSettings() });
  }
}

export const harmonyCameraBridge: VibeVerseCameraBridge = new VibeVerseCameraBridge();
