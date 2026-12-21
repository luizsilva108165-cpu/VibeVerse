import { UIAbility, Want, AbilityConstant } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { harmonyDeviceService } from '../bridge/VibeVerseBridge';

/**
 * Stage Model UIAbility entry point for VibeVerse on HarmonyOS NEXT (API 12+).
 * Applies VibeVerse's #08090B graphite surface before loading the ArkWeb hybrid shell.
 */
export default class EntryAbility extends UIAbility {
  onCreate(_want: Want, _launchParam: AbilityConstant.LaunchParam): void {
    harmonyDeviceService.setContext(this.context);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    try {
      const mainWindow = windowStage.getMainWindowSync();
      mainWindow.setWindowBackgroundColor('#08090B');
      mainWindow.setWindowLayoutFullScreen(true);
      harmonyDeviceService.updateWindowAvoidAreas(mainWindow);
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
    // Window resources released cleanly by Stage Model lifecycle
  }

  onForeground(): void {
    // Foreground lifecycle hook reserved for future native camera session resume
  }

  onBackground(): void {
    // Background lifecycle hook reserved for future native camera session pause
  }
}
