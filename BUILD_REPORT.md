# VibeVerse — Build & Distribution Report

- **App ID:** `com.vibeverse.camera`
- **Version:** `1.0.0` (Build `1`)
- **Build Type:** `debug`
- **Branch:** `unavailable-no-git`
- **Commit:** `unavailable-no-git`
- **Generated At:** `2026-12-21T15:11:42.327Z`
- **Node.js:** `v22.24.0`
- **Workflow Run:** Local environment execution

## Shared Preparation

| Step | Status | Details |
| :--- | :--- | :--- |
| TypeScript (`tsc --noEmit`) | `pass` | Strict project validation |
| Automated Tests | `pass` | Node unit test suites |
| Vite Production Build | `pass` | 28 files (37.86 MB) |
| HarmonyOS Asset Sync | `synced` | `harmonyos/entry/src/main/rawfile/dist/` |

## Platform Build Results

| Platform | Status | Package | Size | Signature | Download | Blocker / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **ANDROID** | `BLOCKED` | `APK/AAB` | — | `pending` | — | Java/JDK, Gradle daemon toolchain, and Android SDK (API 36) are unavailable in this Linux container. Use GitHub Actions workflow .github/workflows/build-android.yml (ubuntu-latest) to generate the verified APK. |
| **IOS** | `BLOCKED` | `IPA` | — | `pending` | — | macOS, Xcode, and Apple signing credentials (IOS_CERTIFICATE_P12_BASE64 / PASSWORD / PROVISIONING_PROFILE_BASE64 / IOS_TEAM_ID) are unavailable in this Linux container. Use .github/workflows/build-ios.yml (macos-latest). |
| **HARMONYOS** | `BLOCKED` | `HAP` | — | `pending` | — | Official Huawei HarmonyOS SDK / DevEco Command Line Tools, Hvigor, and OHPM are unavailable in this Linux container. Web assets synced to harmonyos/entry/src/main/rawfile/dist/. Configure a self-hosted runner with HARMONYOS_RUNNER for .github/workflows/build-harmonyos.yml. |

> No fabricated binaries, signatures, or download links are ever produced. Links appear only for verified artifacts uploaded from completed CI runs.
