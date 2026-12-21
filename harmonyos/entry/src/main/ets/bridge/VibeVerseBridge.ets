import { HarmonyDeviceService } from '../services/HarmonyDeviceService';
import {
  HarmonyBridgeInfo,
  HarmonyHapticStyle,
} from './VibeVerseBridgeTypes';

export const VIBEVERSE_HARMONY_BRIDGE_NAME = 'VibeVerseHarmonyBridge';
export const VIBEVERSE_HARMONY_BRIDGE_VERSION = '1.0.0';

/**
 * ArkWeb javaScriptProxy controller exposing VibeVerse native HarmonyOS services
 * to the shared React + TypeScript application under `window.VibeVerseHarmonyBridge`.
 *
 * Methods return serialized JSON strings so cross-engine ArkWeb calls stay predictable
 * across HarmonyOS NEXT API revisions. Future native modules (camera, storage, media)
 * should register alongside `deviceService` without restructuring the web layer.
 */
export class VibeVerseBridge {
  private readonly deviceService: HarmonyDeviceService;

  constructor(deviceService: HarmonyDeviceService) {
    this.deviceService = deviceService;
  }

  public getBridgeInfo(): string {
    const caps = this.deviceService.getDeviceCapabilities();
    const info: HarmonyBridgeInfo = {
      platform: 'harmonyos',
      bridgeVersion: VIBEVERSE_HARMONY_BRIDGE_VERSION,
      generation: caps.generation,
      distributionOSName: caps.distributionOSName,
      distributionOSVersion: caps.distributionOSVersion,
      osFullName: caps.osFullName,
      sdkApiVersion: caps.sdkInt,
      arkWebHybrid: true,
      nativeCameraEngineImplemented: true,
      modules: ['device', 'layout', 'haptics', 'features', 'camera'],
    };
    return JSON.stringify(info);
  }

  public getDeviceCapabilities(): string {
    return JSON.stringify(this.deviceService.getDeviceCapabilities());
  }

  public getHardwareLayoutInfo(): string {
    return JSON.stringify(this.deviceService.getHardwareLayoutInfo());
  }

  public getRingerMode(): string {
    return JSON.stringify(this.deviceService.getRingerMode());
  }

  public setCameraControlActive(enabled: boolean): string {
    return JSON.stringify(this.deviceService.setCameraControlActive(enabled));
  }

  public triggerHaptic(style: string): string {
    let normalized: HarmonyHapticStyle = 'light';
    if (
      style === 'medium' ||
      style === 'heavy' ||
      style === 'selection' ||
      style === 'success'
    ) {
      normalized = style;
    }
    return JSON.stringify(this.deviceService.triggerHaptic(normalized));
  }

  public getSupportedFeatures(): string {
    return JSON.stringify(this.deviceService.getSupportedFeatures());
  }
}

export const harmonyDeviceService = new HarmonyDeviceService();
export const harmonyBridge = new VibeVerseBridge(harmonyDeviceService);
