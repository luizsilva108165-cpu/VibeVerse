# VibeVerse — Universal Device Optimization & Adaptive Performance Guide (Phase 63831)

## 1. Root-Cause Performance Bottlenecks Found

Inspecting the actual VibeVerse codebase revealed concrete reasons why Capacitor Android WebView builds lagged and froze on entry-level phones (such as the Samsung Galaxy A05 class) compared to desktop/flagship Chrome:

| # | Bottleneck | Location | Impact | Fix Applied |
| --- | --- | --- | --- | --- |
| 1 | Software VP9 selected before hardware H.264/AVC | `exportService.ts`, `capabilityManager.ts` | Massive CPU spike, overheating, A/V drift & freezes during recording on budget MediaTek/Unisoc/Exynos chips | Prioritize hardware-friendly `H.264/AVC` (`video/mp4;codecs=avc1`) on mobile & whenever native HW VP9 is absent |
| 2 | `preserveDrawingBuffer: true` in live WebGL context | `webglFilterEngine.ts` | Disables swap optimization and forces full GPU readback every frame on Mali/Adreno Android WebView | Default `preserveDrawingBuffer: false` for live preview |
| 3 | Unthrottled per-frame WebGL → 2D `bgCanvas` copy | `CameraView.tsx` | Synchronous GPU flush every single frame just to update a heavily blurred background | Throttled via `budget.bgCanvasUpdateIntervalMs` (75–260ms) — zero visual regression on blurred background |
| 4 | Redundant processing on unchanged video frames | `CameraView.tsx` | On 60/90/120Hz displays, `requestAnimationFrame` re-uploaded unchanged 30fps camera frames 2–4× too often | Added `lastVideoTimeRef` + render-signature check to skip duplicate unchanged frames |
| 5 | `willReadFrequently: true` on non-warp 2D canvases | `CameraView.tsx` | Forced Chromium/Android WebView onto software CPU rasterization for simple vector overlays | Only enable `willReadFrequently: true` when pixel warps or AI filter extras actually call `getImageData` |
| 6 | Full-resolution CPU `ctx.filter = 'blur(...)'` in Portrait mode | `portraitSegmentation.ts` | Very slow on mobile WebViews | Downscaled bokeh scratch buffer (`blurScale` 0.25–0.5) → 4×–16× faster and smoother bokeh |
| 7 | `trackedFaceCount` in `renderLoop` `useEffect` dependencies | `CameraView.tsx` | Restarted the `requestAnimationFrame` loop every time a face entered/exited | Moved to `trackedFaceCountRef` |
| 8 | Hardcoded `maxDim = 1280` for WebGL live preview | `webglFilterEngine.ts` | Oversized preview textures on constrained GPUs | Driven by `budget.previewMaxDim` (540–1280) while final photo capture stays up to `4096` |
| 9 | Overlapping `startCamera()` race & unbounded recording buffer | `useCamera.ts`, `useRecorder.ts` | Risk of stale camera streams staying open or OOM crashes during extended recordings on 3–4GB RAM phones | Added `startRequestIdRef` abort guard + `maxBufferedBytes` backpressure clean stop |

## 2. Android 8.0 (API 26) Discrepancy Resolved

- **Previous actual configuration:** `android/variables.gradle` had `minSdkVersion = 24` (Android 7.0 Nougat), `compileSdkVersion = 36`, `targetSdkVersion = 36`.
- **Updated configuration:** `android/variables.gradle` now sets **`minSdkVersion = 26` (Android 8.0 Oreo)**, matching the approved minimum without unnecessarily raising it.
- All newer Android APIs remain guarded by `Build.VERSION.SDK_INT` checks:
  - API 28 (`Build.VERSION_CODES.P`): `DisplayCutout`, `INFO_SUPPORTED_HARDWARE_LEVEL_EXTERNAL`
  - API 29 (`Build.VERSION_CODES.Q`): `PowerManager.getCurrentThermalStatus()`, `MediaCodecInfo.isHardwareAccelerated()`
  - API 30 (`Build.VERSION_CODES.R`): `Activity.getDisplay()`
  - API 31 (`Build.VERSION_CODES.S`): `Build.SOC_MODEL`

## 3. Device Intelligence & 4 Dynamic Adaptive Profiles

`src/services/deviceIntelligence.ts` inspects **only genuinely exposed hardware data** (never fabricating specs):
- **Native Android (`VibeVerseDevicePlugin.java`):** OS version, SDK int, manufacturer/brand/model/hardware, SoC model (API 31+), supported ABIs, total/available RAM, `memoryClass`, `isLowRamDevice`, battery %/charging, `isPowerSaveMode`, thermal status (API 29+), display refresh rate, Camera2 hardware level & optional depth sensor, and hardware encoders (`AVC`, `HEVC`, `VP9`, `VP8`).
- **Native iOS (`VibeVerseDevicePlugin.swift`):** Model identifier, iOS version, CPU cores, physical/available memory, thermal state, Low Power Mode, battery %/charging, `maximumFramesPerSecond`, optional LiDAR/TrueDepth presence.
- **Browser / WebGL:** `WEBGL_debug_renderer_info` (when unmasked), WebGL2 support, `MAX_TEXTURE_SIZE`, `MAX_RENDERBUFFER_SIZE`, `MAX_VIEWPORT_DIMS`, software renderer detection, `MediaRecorder.isTypeSupported`, and `navigator.getBattery()` when available.

### Profile Budgets (`AdaptivePerformanceManager`)

| Setting | `entry` (Entry-Level) | `balanced` (Balanced) | `high` (High Perf.) | `flagship` (Flagship) |
| --- | --- | --- | --- | --- |
| Preview Max Dim (idle / rec) | 720 / 540 | 720 / 720 | 1280 / 960 | 1280 / 960 |
| Work Canvas Max Dim | 540 | 720 | 960 / 720 rec | 960 / 720 rec |
| Blurred BG Copy Interval | 260 ms | 180 ms | 110 ms | 75 ms |
| MediaPipe AR Interval (idle / rec) | 90 / 120 ms | 55 / 70 ms | 38 / 50 ms | 33 / 42 ms |
| Portrait Blur Scale | 0.25× | 0.35× | 0.45× | 0.50× |
| Max Recording FPS | 30 FPS | 30 FPS | 60 FPS | 60 FPS |
| Recording Bitrate Cap | 2.8 Mbps | 4.8 Mbps | 7.5 Mbps | 10.0 Mbps |
| Timeslice / Memory Guard | 1500 ms / 96 MB | 1000 ms / 140 MB | 1000 ms / 180 MB | 1000 ms / 220 MB |
| Prefer HW H.264 | Always `true` | Capability-based | Capability-based | Capability-based |

**Anti-oscillation hysteresis:** Minimum `4.5s` cooldown after downgrade, `9.0s` cooldown + 6 sustained healthy windows before upgrading. Thermal `severe`/`critical` or memory pressure steps down immediately and suggests scratch-buffer release.

## 4. Manufacturer & Platform Compatibility Considerations

Broad capability-driven adjustments (never hardcoded to a single model):
- **Samsung (incl. Galaxy A05 class):** Throttled WebGL→2D copy, downscaled portrait blur, H.264-first encoding when VP9 is software, low-RAM memory guard.
- **Motorola:** Camera2 `LEGACY`/`LIMITED` guards, H.264 hardware encoder preference.
- **Xiaomi / Redmi / POCO:** Aggressive thermal & memory headroom triggers, automatic scratch-buffer release.
- **Google Pixel:** Full thermal status integration and WebGL2 probe.
- **Other Android OEMs:** Generic capability-based fallbacks from API 26 through API 36.
- **Apple iPhone & iPad:** WKWebView downscaled blur, Low Power Mode awareness, MP4/H.264 preference, honest VideoToolbox deferral to Stage 2.

## 5. Device Compatibility Test Matrix

> **Honest Validation Status:** Automated TypeScript, Vite build, and Capacitor sync checks ran in this Linux container. **No physical Android/iOS devices or `xcodebuild`/`gradlew` toolchains are attached here.** Real-device items remain marked `Pending physical hardware test`.

| Device Class / OS | Code/API Guards | Build/Sync | Physical Hardware Test |
| --- | --- | --- | --- |
| **Samsung Galaxy A05 (Entry-Level, priority)** | Entry profile, H.264-first, throttled BG copy, 0.25× blur, 96 MB buffer cap | Synced | **Pending physical device** |
| Android 8.0 / 8.1 (API 26–27) | `minSdkVersion = 26`, API 28/29/30/31 guarded | Synced | Pending physical device |
| Android 9 (API 28) | Cutout API guarded, thermal API 29 guarded | Synced | Pending physical device |
| Android 10–11 (API 29–30) | Thermal status & `isHardwareAccelerated()` active | Synced | Pending physical device |
| Android 12–13 (API 31–33) | `SOC_MODEL`, granular media permissions preserved | Synced | Pending physical device |
| Android 14–15+ (API 34–36) | `compileSdk`/`targetSdk = 36`, edge-to-edge safe areas | Synced | Pending physical device |
| Motorola / Xiaomi / Redmi / POCO / Pixel | Broad capability & thermal quirks | Synced | Pending physical device |
| iPhone / iPad (iOS 15.0+) | Swift battery/Low Power/Hz plugin, MP4/H.264, `PrivacyInfo.xcprivacy` | Synced | Pending macOS Xcode + device |

### Galaxy A05 Physical Test Checklist (When Connected via USB/ADB)
1. Cold app startup & time to first live camera frame (`cameraStartupMs` in Live Diagnostics).
2. Photo capture (Original, Filter, Beauty Pro, Portrait, Night).
3. Video recording (1 min, 3 min, 5 min): verify H.264/MP4 selected, no freeze, audio sync intact, thermal behavior.
4. Zoom (pinch & physical volume keys), front/rear switch, background/foreground resume.
5. MediaPipe Face Landmarker AR lenses & Portrait segmentation CPU/GPU FPS & P95 frame time.
6. Gallery scrolling, Studio editing, and extended 15-minute session memory stability.
