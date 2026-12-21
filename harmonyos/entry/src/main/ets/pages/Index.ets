import { abilityAccessCtrl, common, Permissions } from '@kit.AbilityKit';
import { webview } from '@kit.ArkWeb';
import {
  harmonyBridge,
  VIBEVERSE_HARMONY_BRIDGE_NAME,
} from '../bridge/VibeVerseBridge';

/**
 * VibeVerse HarmonyOS ArkUI host page embedding ArkWeb.
 *
 * Loads the shared React + TypeScript + Vite build from `rawfile/dist/index.html`
 * and exposes `window.VibeVerseHarmonyBridge` for native device intelligence.
 *
 * Camera and microphone permissions are requested strictly on demand when
 * ArkWeb signals a media capture request from the bundled local app.
 */
@Entry
@Component
struct Index {
  private readonly webController: webview.WebviewController = new webview.WebviewController();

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
    Column() {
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
