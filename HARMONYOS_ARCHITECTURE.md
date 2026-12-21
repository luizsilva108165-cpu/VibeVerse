# VibeVerse — HarmonyOS Platform Architecture & Foundation Guide

## 1. Overview (Phase 63832 Completed)

VibeVerse now defines a clean **three-platform foundation** preserving the shared **React 19 + TypeScript + Vite + Tailwind CSS v4** application across Web, Android, iOS, and Huawei HarmonyOS:

| Platform | Native Shell & UI | Native Language | Packaging |
| --- | --- | --- | --- |
| **Android** | Capacitor + WebView | Java/Kotlin (`VibeVerseDevicePlugin.java`) | Gradle (`com.vibeverse.camera`) — **preserved unchanged** |
| **iOS** | Capacitor + WKWebView (`CapApp-SPM`) | Swift (`VibeVerseDevicePlugin.swift`) | Xcode (`com.vibeverse.camera`) — **preserved unchanged** |
| **HarmonyOS** | DevEco Studio Stage Model + ArkUI + **ArkWeb** | **ArkTS** (`EntryAbility.ets`, `HarmonyDeviceService.ets`, `VibeVerseBridge.ets`) | OHPM / Hvigor (`com.vibeverse.camera`) — **new foundation** |
| **Shared App** | React + TypeScript + WebGL + MediaPipe + Firebase | TypeScript | Vite (`dist/`) |

## 2. HarmonyOS Generations & SDK Compatibility

HarmonyOS generations differ fundamentally in runtime, APIs, and Android compatibility. VibeVerse **does not** treat HarmonyOS as generic Android:

| Generation Token | Meaning | Runtime & API Model | VibeVerse Strategy |
| --- | --- | --- | --- |
| `harmonyos-next` | HarmonyOS NEXT / HarmonyOS 5.0+ (API 12+) | Pure ArkTS Stage Model, **no Android/AOSP runtime** | Dedicated ArkUI + ArkWeb hybrid shell (`harmonyos/`) with `VibeVerseHarmonyBridge` `javaScriptProxy` |
| `harmonyos-legacy-aosp` | HarmonyOS 2 / 3 / 4 | Dual-framework AOSP-compatible WebView | Tagged explicitly as `platform: 'harmonyos'`, `generation: 'harmonyos-legacy-aosp'`; can still consume Capacitor device metrics if packaged in the Android shell |
| `openharmony` | Standalone OpenHarmony OS | OpenHarmony distribution without Huawei HarmonyOS marker | Tagged explicitly as `'openharmony'`; never assumes proprietary HMS or Android APIs |
| `unknown` | Unverified generation | Fallback | Capability-driven profile; reports unavailable metrics as `null` or `'unknown'` |

**SDK target for `harmonyos/`:** `compileSdkVersion: "5.0.0(12)"`, `compatibleSdkVersion: "5.0.0(12)"`, `targetSdkVersion: "5.0.0(12)"`, Stage Model (`apiType: "stageMode"`), `deviceTypes: ["phone", "tablet"]`.

> **Important:** Building, signing, or running the `harmonyos/` native `.hap`/`.app` bundle requires **Huawei DevEco Studio** with the HarmonyOS NEXT SDK (not available in this Linux container).

## 3. ArkWeb Hybrid Architecture

Instead of duplicating VibeVerse's UI, WebGL shaders, Beauty Pro, MediaPipe face tracking, AR lenses, AI Effects, Gallery, or Studio Editor in ArkTS:

1. Build the shared web bundle: `npm run build`
2. Sync to ArkWeb rawfile storage: `bash scripts/sync-harmonyos.sh`
   (copies `dist/` to `harmonyos/entry/src/main/rawfile/dist/` and excludes `VibeVerse.apk`)
3. `harmonyos/entry/src/main/ets/pages/Index.ets` embeds ArkWeb (`@kit.ArkWeb`) loading `$rawfile('dist/index.html')` with `#08090B` graphite background matching Android/iOS/Web.
4. `javaScriptProxy` attaches `window.VibeVerseHarmonyBridge` with strictly scoped, JSON-serializing methods.

## 4. Device Intelligence & Honest Reporting

`HarmonyDeviceService.ets` uses official HarmonyOS NEXT `@kit.*` APIs only and returns `null`, `''`, or `'unknown'` whenever data cannot be obtained:

| Metric | Official ArkTS API | Status in Foundation |
| --- | --- | --- |
| Manufacturer / Brand / Model / Hardware | `@kit.BasicServicesKit` (`deviceInfo`) | Implemented |
| OS Version / Distribution OS / API Version / ABIs | `@kit.BasicServicesKit` (`deviceInfo`) | Implemented |
| Thermal State | `@kit.BasicServicesKit` (`thermal.getLevel()`) | Implemented (`nominal` / `light` / `moderate` / `severe` / `critical` / `unknown`) |
| Power-Saving Mode | `@kit.BasicServicesKit` (`power.getPowerMode()`) | Implemented |
| Battery Level & Charging | `@kit.BasicServicesKit` (`batteryInfo`) | Implemented |
| Screen Resolution, Density, Orientation, Refresh Rate | `@kit.ArkUI` (`display.getDefaultDisplaySync()`) | Implemented |
| Safe Areas & Display Cutout | `@kit.ArkUI` (`window.getWindowAvoidArea`) | Implemented |
| Camera Count (read-only) | `@kit.CameraKit` (`getSupportedCameras()`) | Implemented (does **not** open capture session) |
| Haptic Feedback | `@kit.SensorServiceKit` (`vibrator.startVibration`) | Implemented (returns `supported: false` if unavailable) |
| CPU Cores & Total/Available Physical RAM | Not reliably exposed via public Stage Model `deviceInfo` | Returns `null` from native; shared Web layer reads `navigator.hardwareConcurrency` / `performance.memory` where available |
| Marketing SoC String | Not standardized in public `deviceInfo` | Returns `''` |
| Depth Sensor / Camera Hardware Level | Requires next-phase native CameraKit inspection | Returns `false` / `'unknown'` |
| Hardware Video Encoders (`AVCodecKit`) | Deferred to next-phase native camera engine | Returns `false` / `[]` with explicit note |
| Ringer Mode | Requires runtime verification with authorized `@kit.AudioKit` | Returns `'unknown'`, `supported: false` |
| Physical Volume-Button Zoom | Restricted / unverified on ArkWeb | Returns `active: false`, `supported: false` |

## 5. Native Bridge Surface (`window.VibeVerseHarmonyBridge`)

- ArkTS host: `harmonyos/entry/src/main/ets/bridge/VibeVerseBridge.ets`
- ArkTS types: `harmonyos/entry/src/main/ets/bridge/VibeVerseBridgeTypes.ets`
- Shared TS client: `src/services/platform/harmonyosBridge.ts`

Methods exposed:
- `getBridgeInfo()` — bridge version, HarmonyOS generation, OS/API metadata, registered module list
- `getDeviceCapabilities()` — honest hardware/thermal/battery/display/camera discovery metrics
- `getHardwareLayoutInfo()` — screen geometry, safe area, cutout, orientation, honest ringer status
- `getRingerMode()` — honest unsupported status until verified on hardware
- `setCameraControlActive(enabled)` — honest unsupported status on ArkWeb
- `triggerHaptic(style)` — touch haptic via `@kit.SensorServiceKit`
- `getSupportedFeatures()` — execution-layer matrix for all VibeVerse modules

Future modules (`camera`, `storage`, `media`, `hardware`) plug into `VibeVerseBridge` without restructuring the React app.

## 6. Adaptive Performance Integration

HarmonyOS is fully integrated into:
- `src/services/deviceIntelligence.ts` (`DetectedPlatform`, `ManufacturerFamily: 'huawei-harmonyos'`, generation-aware compatibility quirks)
- `src/services/performanceManager.ts` (`NativeDeviceSnapshot.platform` and `harmonyosGeneration`)
- `src/services/hardware/harmonyosCameraProvider.ts` (`NativeHarmonyCameraKitBridge` typed contract for next phase)
- `src/services/hardware/capabilityManager.ts` (exports `harmonyosCameraProvider` and prefers H.264 on HarmonyOS/OpenHarmony/ArkWeb UAs)
- `src/services/hardwareControlBridge.ts` (reads HarmonyOS layout info without fabricating Android fields)

All four adaptive performance profiles (**Entry**, **Balanced**, **High**, **Flagship**) remain preserved and driven strictly by measured hardware, memory, thermal, GPU, encoder, and power-save signals.

## 7. Security & Privacy

- Explicit Stage Model permissions in `harmonyos/entry/src/main/module.json5` with localized reasons (`base` English and `pt_BR`):
  - `ohos.permission.INTERNET`
  - `ohos.permission.CAMERA` (requested strictly on demand via `abilityAccessCtrl` inside `Index.ets` `onPermissionRequest`)
  - `ohos.permission.MICROPHONE` (requested strictly on demand for video recording with audio)
- **No broad storage/gallery permissions** requested prematurely; future native media export should use HarmonyOS `PhotoViewPicker` / `SaveButton` security components.
- `mixedMode(MixedMode.None)` enforces HTTPS-only remote resources inside ArkWeb.
- Zero API keys, Firebase secrets, or private credentials are placed inside `harmonyos/`. `resolveApiUrl(path)` supports optional HTTPS `VITE_API_BASE_URL` for future packaged builds.

## 8. Feature Compatibility Matrix

| VibeVerse Feature | Execution Layer | Status |
| --- | --- | --- |
| Professional camera interface | Shared React + ArkWeb | Ready for ArkWeb validation |
| Photo & video capture | Shared WebRTC / `MediaRecorder` in ArkWeb | Ready (native `CameraKit` planned next phase) |
| WebGL filters | Shared WebGL/GLSL shaders in ArkWeb | Ready for GPU validation |
| Beauty Pro | Shared Canvas/WebGL pipeline | Ready |
| Face tracking & segmentation | Local bundled MediaPipe assets | Ready (verify WASM performance in ArkWeb) |
| AI effects | Shared UI + server-side `/api/ai/*` | Ready (requires HTTPS `VITE_API_BASE_URL` on device) |
| AR effects | Shared AR renderer | Ready |
| Media gallery | IndexedDB local store | Ready |
| Photo & video studio editing | Shared Studio pipeline | Ready |
| Media import & export | Shared browser file APIs | Ready (native `PhotoViewPicker`/`SaveButton` next phase) |
| Settings | Shared React UI + HarmonyOS status copy | Ready |
| Native camera engine | ArkTS `@kit.CameraKit` + `@kit.AVCodecKit` | **Deferred to next phase** (`harmonyosCameraProvider.ts` contract ready) |

## 9. Remaining Requirements for DevEco Studio & Hardware Validation

Because this Linux environment does not include Huawei DevEco Studio, HarmonyOS SDK, Hvigor, or a Huawei HarmonyOS NEXT device:

1. Open `harmonyos/` in **DevEco Studio 5.0+** (API 12+).
2. Add final binary app icon / launch media assets referenced by `app.json5` and `module.json5` (`$media:app_icon`, `$media:layered_image`, `$media:startIcon`).
3. Run `npm run build && bash scripts/sync-harmonyos.sh` before building the HAP/APP in DevEco Studio.
4. Verify on a physical **HarmonyOS NEXT** device (phone & tablet):
   - ArkWeb `rawfile/dist/index.html` asset resolution, WebGL2 support, and MediaPipe WASM execution.
   - On-demand camera & microphone permission prompts via `onPermissionRequest`.
   - `HarmonyDeviceService` exact API signatures against the installed SDK patch version (especially `deviceInfo`, `power.getPowerMode()`, `thermal.getLevel()`, and `vibrator.startVibration` permission requirement — add `ohos.permission.VIBRATE` if required by the target SDK).
   - Safe area / avoid area updates on cutout and foldable/tablet screens.
   - Configure signing certificates in DevEco Studio / AppGallery Connect.
