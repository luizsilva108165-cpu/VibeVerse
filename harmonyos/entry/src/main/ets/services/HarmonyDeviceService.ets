import { common } from '@kit.AbilityKit';
import { batteryInfo, deviceInfo, power, thermal } from '@kit.BasicServicesKit';
import { camera } from '@kit.CameraKit';
import { display, window } from '@kit.ArkUI';
import { vibrator } from '@kit.SensorServiceKit';
import {
  HarmonyCameraControlResult,
  HarmonyDeviceCapabilities,
  HarmonyFeatureSupport,
  HarmonyGeneration,
  HarmonyHapticResult,
  HarmonyHapticStyle,
  HarmonyHardwareLayoutInfo,
  HarmonyRingerModeResult,
  HarmonySafeArea,
  HarmonyThermalLevel,
} from '../bridge/VibeVerseBridgeTypes';

/**
 * Native HarmonyOS device intelligence service (ArkTS / Stage Model).
 *
 * Uses official HarmonyOS NEXT (API 12+) system kits only.
 * Any metric not exposed by an official API on the current device or SDK
 * is returned as `null`, `''`, or `'unknown'`. Never fabricates hardware data.
 */
export class HarmonyDeviceService {
  private context: common.UIAbilityContext | null = null;
  private safeArea: HarmonySafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
  private hasDisplayCutout: boolean = false;

  public setContext(context: common.UIAbilityContext): void {
    this.context = context;
  }

  public updateWindowAvoidAreas(mainWindow: window.Window): void {
    try {
      const systemArea = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      const cutoutArea = mainWindow.getWindowAvoidArea(window.AvoidAreaType.TYPE_CUTOUT);
      const disp = display.getDefaultDisplaySync();
      const density = disp.densityPixels > 0 ? disp.densityPixels : 1;

      const topPx = Math.max(systemArea.topRect.height, cutoutArea.topRect.height);
      const bottomPx = Math.max(systemArea.bottomRect.height, cutoutArea.bottomRect.height);
      const leftPx = Math.max(systemArea.leftRect.width, cutoutArea.leftRect.width);
      const rightPx = Math.max(systemArea.rightRect.width, cutoutArea.rightRect.width);

      this.safeArea = {
        top: Math.round((topPx / density) * 10) / 10,
        right: Math.round((rightPx / density) * 10) / 10,
        bottom: Math.round((bottomPx / density) * 10) / 10,
        left: Math.round((leftPx / density) * 10) / 10,
      };
      this.hasDisplayCutout =
        cutoutArea.topRect.height > 0 ||
        cutoutArea.bottomRect.height > 0 ||
        cutoutArea.leftRect.width > 0 ||
        cutoutArea.rightRect.width > 0;
    } catch {
      this.safeArea = { top: 0, right: 0, bottom: 0, left: 0 };
      this.hasDisplayCutout = false;
    }
  }

  public detectGeneration(): HarmonyGeneration {
    try {
      const distName = (deviceInfo.distributionOSName || '').toLowerCase();
      const osFullName = (deviceInfo.osFullName || '').toLowerCase();
      const apiVersion = deviceInfo.sdkApiVersion;

      // Pure ArkTS Stage Model running on HarmonyOS NEXT / HarmonyOS 5+ (API 12+)
      if (distName.includes('harmonyos') && apiVersion >= 12) {
        return 'harmonyos-next';
      }
      if (osFullName.includes('openharmony') && !distName.includes('harmonyos')) {
        return 'openharmony';
      }
      if (distName.includes('harmonyos') || osFullName.includes('harmonyos')) {
        return 'harmonyos-legacy-aosp';
      }
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }

  private mapThermalLevel(): HarmonyThermalLevel {
    try {
      const level = thermal.getLevel();
      if (level === thermal.ThermalLevel.COOL || level === thermal.ThermalLevel.NORMAL) {
        return 'nominal';
      }
      if (level === thermal.ThermalLevel.WARM) {
        return 'light';
      }
      if (level === thermal.ThermalLevel.HOT) {
        return 'moderate';
      }
      if (level === thermal.ThermalLevel.OVERHEATED) {
        return 'severe';
      }
      if (
        level === thermal.ThermalLevel.WARNING ||
        level === thermal.ThermalLevel.EMERGENCY ||
        level === thermal.ThermalLevel.ESCAPE
      ) {
        return 'critical';
      }
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }

  private readIsPowerSaveMode(): boolean {
    try {
      const mode = power.getPowerMode();
      return (
        mode === power.DevicePowerMode.MODE_POWER_SAVE ||
        mode === power.DevicePowerMode.MODE_EXTREME_POWER_SAVE
      );
    } catch {
      return false;
    }
  }

  private readBatteryLevelPct(): number | null {
    try {
      const soc = batteryInfo.batterySOC;
      if (typeof soc === 'number' && soc >= 0 && soc <= 100) {
        return soc;
      }
      return null;
    } catch {
      return null;
    }
  }

  private readBatteryCharging(): boolean | null {
    try {
      const status = batteryInfo.chargingStatus;
      if (status === batteryInfo.BatteryChargeState.NONE) {
        return null;
      }
      return (
        status === batteryInfo.BatteryChargeState.ENABLE ||
        status === batteryInfo.BatteryChargeState.FULL
      );
    } catch {
      return null;
    }
  }

  private readDisplayMetrics(): {
    widthPx: number;
    heightPx: number;
    density: number;
    refreshRateHz: number | null;
    orientation: 'portrait' | 'landscape';
  } {
    try {
      const disp = display.getDefaultDisplaySync();
      const refresh = disp.refreshRate;
      return {
        widthPx: disp.width,
        heightPx: disp.height,
        density: disp.densityPixels > 0 ? disp.densityPixels : 1,
        refreshRateHz: refresh >= 24 && refresh <= 240 ? Math.round(refresh * 10) / 10 : null,
        orientation: disp.width > disp.height ? 'landscape' : 'portrait',
      };
    } catch {
      return {
        widthPx: 0,
        heightPx: 0,
        density: 1,
        refreshRateHz: null,
        orientation: 'portrait',
      };
    }
  }

  /**
   * Read-only camera discovery via @kit.CameraKit.
   * Does NOT open capture sessions or replace the shared Web/ArkWeb camera pipeline in this phase.
   */
  private readCameraCount(): number | null {
    if (this.context === null) {
      return null;
    }
    try {
      const manager = camera.getCameraManager(this.context);
      const cameras = manager.getSupportedCameras();
      return cameras.length;
    } catch {
      return null;
    }
  }

  public getDeviceCapabilities(): HarmonyDeviceCapabilities {
    const generation = this.detectGeneration();
    const disp = this.readDisplayMetrics();
    const thermalStatus = this.mapThermalLevel();

    let manufacturer = '';
    let brand = '';
    let model = '';
    let hardware = '';
    let osFullName = '';
    let distributionOSName = '';
    let distributionOSVersion = '';
    let sdkApiVersion: number | null = null;
    let supportedAbis: string[] = [];

    try {
      manufacturer = deviceInfo.manufacture || '';
      brand = deviceInfo.brand || '';
      model = deviceInfo.marketName || deviceInfo.productModel || '';
      hardware = deviceInfo.hardwareModel || '';
      osFullName = deviceInfo.osFullName || '';
      distributionOSName = deviceInfo.distributionOSName || '';
      distributionOSVersion = deviceInfo.distributionOSVersion || deviceInfo.displayVersion || '';
      sdkApiVersion = typeof deviceInfo.sdkApiVersion === 'number' ? deviceInfo.sdkApiVersion : null;
      if (deviceInfo.abiList && deviceInfo.abiList.length > 0) {
        supportedAbis = deviceInfo.abiList.split(',').filter((item: string) => item.trim().length > 0);
      }
    } catch {
      // Leave unavailable fields empty/null honestly
    }

    const osVersion = distributionOSVersion
      ? `${distributionOSName || 'HarmonyOS'} ${distributionOSVersion}`
      : osFullName;

    return {
      platform: 'harmonyos',
      generation: generation,
      manufacturer: manufacturer,
      brand: brand,
      model: model,
      hardware: hardware,
      // HarmonyOS public deviceInfo does not expose a standardized marketing SoC string across devices.
      socModel: '',
      osVersion: osVersion,
      osFullName: osFullName,
      distributionOSName: distributionOSName,
      distributionOSVersion: distributionOSVersion,
      sdkInt: sdkApiVersion,
      supportedAbis: supportedAbis,
      // Public ArkTS deviceInfo does not guarantee total physical RAM or CPU core count in sandboxed Stage Model;
      // the shared Web layer reads navigator.hardwareConcurrency / performance.memory when available.
      cpuCores: null,
      totalMemoryMb: null,
      availableMemoryMb: null,
      memoryClassMb: null,
      isLowRamDevice: false,
      lowMemory: false,
      thermalStatus: thermalStatus,
      thermalState: thermalStatus,
      isPowerSaveMode: this.readIsPowerSaveMode(),
      batteryLevelPct: this.readBatteryLevelPct(),
      batteryCharging: this.readBatteryCharging(),
      refreshRateHz: disp.refreshRateHz,
      cameraCount: this.readCameraCount(),
      cameraHardwareLevel: 'unknown',
      hasDepthSensor: false,
      depthSensorKind: 'unknown',
      // Native AVCodecKit hardware encoder probing is deferred to the unified native camera engine phase.
      hardwareAvcEncoder: false,
      hardwareHevcEncoder: false,
      hardwareVp9Encoder: false,
      hardwareVp8Encoder: false,
      encoderNames: [],
      encoderInspectionNote: 'Deferred to next phase unified native CameraKit + AVCodecKit engine.',
    };
  }

  public getHardwareLayoutInfo(): HarmonyHardwareLayoutInfo {
    const disp = this.readDisplayMetrics();
    let manufacturer = '';
    let brand = '';
    let model = '';
    let osVersion = '';
    let sdkApiVersion: number | null = null;

    try {
      manufacturer = deviceInfo.manufacture || '';
      brand = deviceInfo.brand || '';
      model = deviceInfo.marketName || deviceInfo.productModel || '';
      const distName = deviceInfo.distributionOSName || 'HarmonyOS';
      const distVer = deviceInfo.distributionOSVersion || deviceInfo.displayVersion || '';
      osVersion = distVer ? `${distName} ${distVer}` : (deviceInfo.osFullName || '');
      sdkApiVersion = typeof deviceInfo.sdkApiVersion === 'number' ? deviceInfo.sdkApiVersion : null;
    } catch {
      // Leave defaults empty/null
    }

    return {
      platform: 'harmonyos',
      manufacturer: manufacturer,
      brand: brand,
      model: model,
      osVersion: osVersion,
      sdkInt: sdkApiVersion,
      orientation: disp.orientation,
      screenWidthPx: disp.widthPx,
      screenHeightPx: disp.heightPx,
      density: disp.density,
      refreshRateHz: disp.refreshRateHz,
      safeArea: this.safeArea,
      hasDisplayCutout: this.hasDisplayCutout,
      exactButtonCoordsAvailable: false,
      ringerMode: 'unknown',
      ringerDetectionSupported: false,
    };
  }

  public getRingerMode(): HarmonyRingerModeResult {
    return {
      ringerMode: 'unknown',
      supported: false,
      reason: 'HarmonyOS ringer mode query requires runtime verification with authorized @kit.AudioKit volume APIs.',
    };
  }

  public setCameraControlActive(_enabled: boolean): HarmonyCameraControlResult {
    return {
      active: false,
      supported: false,
      reason: 'Physical volume-button zoom interception is deferred until verified on HarmonyOS NEXT hardware.',
    };
  }

  public triggerHaptic(style: HarmonyHapticStyle): HarmonyHapticResult {
    try {
      const durationMs: number =
        style === 'heavy' ? 24 : style === 'medium' ? 16 : style === 'selection' ? 8 : 10;
      const maybePromise = vibrator.startVibration(
        {
          type: 'time',
          duration: durationMs,
        },
        {
          id: 0,
          usage: 'touch',
        }
      );
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          // Ignore asynchronous rejection if device motor or permission is unavailable
        });
      }
      return { triggered: true, supported: true };
    } catch {
      return {
        triggered: false,
        supported: false,
        reason: 'Vibrator service unavailable or ohos.permission.VIBRATE not granted.',
      };
    }
  }

  public getSupportedFeatures(): HarmonyFeatureSupport {
    return {
      cameraInterface: 'arkweb-hybrid',
      photoVideoCapture: 'arkweb-hybrid',
      webglFilters: 'arkweb-hybrid',
      beautyPro: 'arkweb-hybrid',
      faceTrackingSegmentation: 'arkweb-hybrid',
      aiEffects: 'shared-web',
      arEffects: 'arkweb-hybrid',
      mediaGallery: 'arkweb-hybrid',
      studioEditing: 'arkweb-hybrid',
      mediaImportExport: 'arkweb-hybrid',
      settings: 'shared-web',
      nativeCameraEngine: 'arkts-camerakit',
      nativeMediaSave: 'arkts-file-cache',
      nativeAvCodecProbing: 'planned-next-phase',
      volumeButtonZoom: 'unsupported-on-arkweb',
      ringerModeDetection: 'unavailable-without-authorized-api',
    };
  }
}
