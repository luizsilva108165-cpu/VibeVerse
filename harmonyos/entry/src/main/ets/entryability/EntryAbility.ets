import { UIAbility, Want, AbilityConstant } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { harmonyDeviceService } from '../bridge/VibeVerseBridge';
import { harmonyCameraEngine } from '../bridge/VibeVerseCameraBridge';

/**
 * Stage Model UIAbility entry point for VibeVerse on HarmonyOS NEXT (API 12+).
 * Applies VibeVerse's #08090B graphite surface before loading the ArkWeb hybrid shell.
 */
export default class EntryAbility extends UIAbility {
  onCreate(_want: Want, _launchParam: AbilityConstant.LaunchParam): void {
    harmonyDeviceService.setContext(this.context);
    harmonyCameraEngine.setContext(this.context);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    try {
      const mainWindow = windowStage.getMainWindowSync();
      mainWindow.setWindowBackgroundColor('#08090B');
      mainWindow.setWindowLayoutFullScreen(true);
      harmonyDeviceService.updateWindowAvoidAreas(mainWindow);
      harmonyCameraEngine.setMainWindow(mainWindow);
      mainWindow.on('avoidAreaChange', () => {
        harmonyDeviceService.updateWindowAvoidAreas(mainWindow);
      });
    } catch {
      // Keep default window settings if immersive setup fails on emulator/device
    }

    windowStage.loadContent('pages/Index', (err) => {
      if (err && err.code) {
        return;
      }
    });
  }

  onWindowStageDestroy(): void {
    harmonyCameraEngine.stopCamera();
  }

  onForeground(): void {
    // Foreground resume handled cleanly by camera screen lifecycle
  }

  onBackground(): void {
    harmonyCameraEngine.onBackground();
  }
}
