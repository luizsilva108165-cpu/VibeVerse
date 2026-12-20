# VibeVerse — iOS Architecture & Stage 1 Foundation Guide

## 1. Overview (Stage 1 Completed)

VibeVerse now shares a single **React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Capacitor 8** codebase targeting Web, Android, and Apple iOS.

- **Web & Server:** Unchanged (`server.ts` Express + Vite dev middleware on port 3000).
- **Android:** Completely preserved (existing Gradle project, `MainActivity.java`, `VibeVerseDevicePlugin.java`, CameraX/Camera2 contracts, MediaPipe local assets).
- **iOS (Stage 1 Foundation):**
  - `@capacitor/ios@8` added using Capacitor 8's native **Swift Package Manager (`CapApp-SPM`)** integration (no CocoaPods required).
  - Xcode project created at `ios/App/App.xcodeproj` with bundle identifier `com.vibeverse.camera`, deployment target `iOS 15.0`, and universal target (`TARGETED_DEVICE_FAMILY = "1,2"` for iPhone & iPad).
  - Custom `VibeVerseBridgeViewController.swift` (registered via `SceneDelegate.swift`) loads `VibeVerseDevicePlugin.swift` and applies VibeVerse's `#08090B` graphite background prior to WebView render.
  - Privacy declarations added in `Info.plist`, localized `en.lproj/InfoPlist.strings` and `pt-BR.lproj/InfoPlist.strings`, and `PrivacyInfo.xcprivacy`.
  - Unified TypeScript platform service created at `src/services/platform/platformService.ts` and typed Stage 2 AVFoundation contract at `src/services/hardware/iosCameraProvider.ts`.
  - Unsigned Simulator validation CI workflow added at `.github/workflows/build-ios.yml`.

## 2. Backend API Compatibility (HTTPS on Mobile)

Currently, two frontend flows call server-side Gemini endpoints hosted by `server.ts`:

1. `POST /api/ai/generate-effect` (`src/components/ai/CreateWithAIView.tsx`)
2. `POST /api/ai/moderate-effect` (`src/services/aiEffectsLibraryService.ts`)

`GEMINI_API_KEY` remains strictly server-side and must **never** be bundled into Android or iOS builds.

### How `resolveApiUrl(path)` Works

`src/services/platform/platformService.ts` provides `resolveApiUrl(path)`:

- **On Web (same-origin server):** Returns the relative path as-is (e.g. `/api/ai/generate-effect`).
- **On Native Mobile (Android/iOS):** Reads optional `VITE_API_BASE_URL` (defined as a commented empty placeholder in `.env.example`). When configured to your production HTTPS backend (for example `https://api.yourdomain.com`), requests resolve cleanly against that origin.
- No production URL is hardcoded in the repository.

### Adopting `resolveApiUrl` When Deploying Mobile Builds

Before shipping a standalone mobile build that calls AI generation/moderation without a same-origin proxy:
1. Deploy `server.ts` behind HTTPS with CORS configured to allow Capacitor origins (`capacitor://localhost` for iOS and `https://localhost` for Android).
2. Set `VITE_API_BASE_URL` at mobile build time (e.g., via CI repository variables or local `.env.production.local`).
3. Route the two `fetch(...)` calls through `resolveApiUrl(...)` (intentionally deferred until a production backend URL exists so Web behavior remains untouched).

## 3. Honest iOS Platform Capabilities (Stage 1)

`VibeVerseDevicePlugin.swift` mirrors Android's `VibeVerseDevice` JS contract without fabricating unsupported hardware behavior:

| Capability | Android | iOS (Stage 1) |
| --- | --- | --- |
| CPU cores / Physical RAM / Thermal state | Native `ActivityManager` / `PowerManager` | Native `ProcessInfo` / `os_proc_available_memory()` |
| Safe area & cutout detection | Native `WindowInsets` / `DisplayCutout` | Native `window.safeAreaInsets` & `UIScreen` |
| Optional depth hardware detection | `CameraManager` (`REQUEST_AVAILABLE_CAPABILITIES_DEPTH_OUTPUT`) | `AVCaptureDevice.DiscoverySession` (LiDAR iOS 15.4+ / TrueDepth) |
| Haptic feedback | Vibration / Android haptics | `UIImpactFeedbackGenerator` / `UISelectionFeedbackGenerator` / `UINotificationFeedbackGenerator` |
| Physical mute switch reading | `AudioManager.getRingerMode()` | **Not supported (`ringerDetectionSupported: false`)** — no public iOS API reliably reads the hardware mute switch |
| Unrestricted volume-button zoom | `MainActivity.dispatchKeyEvent` | **Not supported (`active: false, supported: false`)** — restricted by iOS; Stage 2 can evaluate `AVCaptureEventInteraction` (iOS 17.2+) |
| Native hardware video encoder list | `MediaCodecList` | Deferred to Stage 2 (`VideoToolbox` probing alongside AVFoundation) |

Basic AR face tracking continues to run locally via bundled MediaPipe Face Landmarker assets with zero mandatory LiDAR/TrueDepth/ToF requirement.

## 4. Privacy & App Store Readiness

- **`Info.plist` & Localized Strings (`en`, `pt-BR`):**
  - `NSCameraUsageDescription`
  - `NSMicrophoneUsageDescription`
  - `NSPhotoLibraryUsageDescription`
  - `NSPhotoLibraryAddUsageDescription`
  - `ITSAppUsesNonExemptEncryption` set to `false` (standard OS HTTPS/TLS only)
  - `UIRequiredDeviceCapabilities` set to `arm64`
- **`PrivacyInfo.xcprivacy`:**
  - `NSPrivacyTracking`: `false`
  - `NSPrivacyAccessedAPITypes`: `NSPrivacyAccessedAPICategoryUserDefaults` with reason `CA92.1`
  - Before App Store submission, review Firebase SDK privacy manifests and update `NSPrivacyCollectedDataTypes` and App Store Connect App Privacy labels to match actual enabled features (Auth, Firestore, AI effect publishing).
- **App Store Guideline 4.8 Notice (Sign in with Apple):**
  - When third-party sign-in (such as Google Sign-In) is offered in the iOS App Store build, Apple requires providing **Sign in with Apple** (or an equivalent privacy-preserving login option) alongside it. Implementation is planned for a later stage before App Store submission.

## 5. Manual Xcode & Apple Developer Setup Required

Building and signing for physical iOS devices or TestFlight requires macOS + Xcode (cannot be executed on Linux containers):

1. Open the project on macOS after syncing:
   ```bash
   npm run build
   rm -f dist/VibeVerse.apk
   npx cap sync ios
   npx cap open ios
   ```
2. In Xcode, select the **App** target → **Signing & Capabilities**:
   - Select your real **Apple Developer Team**.
   - Confirm or customize **Bundle Identifier** (`com.vibeverse.camera` must be registered under your Apple Developer account).
3. Replace placeholder app icon / splash assets in `ios/App/App/Assets.xcassets` with final 1024×1024 App Store branding artwork if needed.
4. For automated signed archives in GitHub Actions (`.github/workflows/build-ios.yml`), configure these real repository secrets:
   - `APPLE_CERTIFICATE_P12_BASE64`
   - `APPLE_CERTIFICATE_PASSWORD`
   - `APPLE_PROVISIONING_PROFILE_BASE64`
   - `APPLE_TEAM_ID`
   - Optional repository variable: `VITE_API_BASE_URL` (your HTTPS backend URL).
5. Test on a physical iPhone (iOS 15.0+): camera permission prompt, microphone recording, photo library import/export, WebGL/MediaPipe AR performance, and safe-area layout across Dynamic Island / notch devices.

## 6. Deferred to Stage 2+ (Not Started)

- Native Swift `AVFoundation` camera capture plugin (`IOSAVFoundationProvider` implementation) with multi-lens switching, HDR/60fps/4K format enumeration, and `VideoToolbox` encoder probing.
- Native `PHPhotoLibrary` save/export plugin (symmetric with Android MediaStore).
- Optional iOS 17.2+ `AVCaptureEventInteraction` camera button support.
- Sign in with Apple integration and full App Store Connect privacy review.
- `resolveApiUrl` migration once a production HTTPS backend domain is deployed.
