import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import {
  harmonyBridge,
  VIBEVERSE_HARMONY_BRIDGE_NAME,
} from '../bridge/VibeVerseBridge';
import {
  harmonyCameraBridge,
  harmonyCameraEngine,
  VIBEVERSE_HARMONY_CAMERA_BRIDGE_NAME,
} from '../bridge/VibeVerseCameraBridge';

/**
 * VibeVerse HarmonyOS ArkUI host page embedding ArkWeb over an optional native XComponent preview surface.
 *
 * Loads the shared React + TypeScript + Vite build from `rawfile/dist/index.html`
 * and exposes `window.VibeVerseHarmonyBridge` and `window.VibeVerseHarmonyCameraBridge`.
 *
 * Camera and microphone permissions are requested strictly on demand.
 */
@Entry
@Component
struct Index {
  private readonly webController: webview.WebviewController = new webview.WebviewController();
  private readonly xComponentController: XComponentController = new XComponentController();

  aboutToAppear(): void {
    harmonyCameraEngine.setEventEmitter((eventName, payload) => {
      try {
        const detailJson = JSON.stringify({
          event: eventName,
          timestampMs: Date.now(),
          data: payload,
        })
          .replace(/\u2028/g, '\\u2028')
          .replace(/\u2029/g, '\\u2029');
        this.webController.runJavaScript(
          `window.dispatchEvent(new CustomEvent('vibeverse-harmony-camera-event', { detail: ${detailJson} }));`
        );
      } catch {
        // Ignore if ArkWeb controller is not ready yet
      }
    });
  }

  private requestMediaPermissionsIfNeeded(
    needVideo: boolean,
    needAudio: boolean
  ): Promise<boolean> {
    const context = getContext(this) as common.UIAbilityContext;
    const atManager = abilityAccessCtrl.createAtManager();
    const permissions: Permissions[] = [];
    if (needVideo) {
      permissions.push('ohos.permission.CAMERA');
    }
    if (needAudio) {
      permissions.push('ohos.permission.MICROPHONE');
    }
    if (permissions.length === 0) {
      return Promise.resolve(false);
    }

    return atManager
      .requestPermissionsFromUser(context, permissions)
      .then((result) => {
        for (let i = 0; i < result.authResults.length; i++) {
          if (result.authResults[i] !== 0) {
            return false;
          }
        }
        return true;
      })
      .catch(() => false);
  }

  build() {
    Stack() {
      XComponent({
        id: 'vibeverse_camera_preview',
        type: XComponentType.SURFACE,
        controller: this.xComponentController,
      })
        .width('100%')
        .height('100%')
        .onLoad(() => {
          const surfaceId = this.xComponentController.getXComponentSurfaceId();
          harmonyCameraEngine.setPreviewSurfaceId(surfaceId);
        })

      Web({
        src: $rawfile('dist/index.html'),
        controller: this.webController,
      })
        .width('100%')
        .height('100%')
        .backgroundColor('#08090B')
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(true)
        .imageAccess(true)
        .mediaPlayGestureAccess(false)
        .mixedMode(MixedMode.None)
        .javaScriptProxy({
          object: harmonyBridge,
          name: VIBEVERSE_HARMONY_BRIDGE_NAME,
          methodList: [
            'getBridgeInfo',
            'getDeviceCapabilities',
            'getHardwareLayoutInfo',
            'getRingerMode',
            'setCameraControlActive',
            'triggerHaptic',
            'getSupportedFeatures',
          ],
          controller: this.webController,
        })
        .javaScriptProxy({
          object: harmonyCameraBridge,
          name: VIBEVERSE_HARMONY_CAMERA_BRIDGE_NAME,
          methodList: [
            'initializeCamera',
            'stopCamera',
            'switchCamera',
            'capturePhoto',
            'startRecording',
            'stopRecording',
            'pauseRecording',
            'resumeRecording',
            'setZoom',
            'setFocus',
            'setExposure',
            'setFlash',
            'prepareScreenFlash',
            'restoreScreenFlash',
            'setPreviewVisible',
            'getCameraCapabilities',
            'getCameraState',
            'checkPermissions',
            'requestPermission',
            'openAppSettings',
          ],
          controller: this.webController,
        })
        .onPermissionRequest((event) => {
          if (!event || !event.request) {
            return;
          }
          const resources = event.request.getAccessibleResource();
          const needVideo = resources.includes(ProtectedResourceType.VIDEO_CAPTURE);
          const needAudio = resources.includes(ProtectedResourceType.AUDIO_CAPTURE);

          if (!needVideo && !needAudio) {
            event.request.deny();
            return;
          }

          this.requestMediaPermissionsIfNeeded(needVideo, needAudio).then((granted) => {
            if (granted) {
              const grantResources: ProtectedResourceType[] = [];
              if (needVideo) {
                grantResources.push(ProtectedResourceType.VIDEO_CAPTURE);
              }
              if (needAudio) {
                grantResources.push(ProtectedResourceType.AUDIO_CAPTURE);
              }
              event.request.grant(grantResources);
            } else {
              event.request.deny();
            }
          });
        })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#08090B')
  }
}
