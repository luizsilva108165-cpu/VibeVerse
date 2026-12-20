# VibeVerse — Guia Android APK (Debug & Release Assinada)

O projeto já está totalmente preparado com **Capacitor 8**, projeto nativo em `android/`, permissões de câmera/microfone/mídia, tema escuro `#08090B`, ícones automáticos a partir do logo oficial, suporte a assinatura de release e workflow no GitHub Actions.

## Dados do app
- **Nome:** VibeVerse
- **Package ID:** `com.vibeverse.camera`
- **Min SDK:** Android 7.0 (API 24)
- **Target SDK:** Android 16 (API 36)

---

## 1. Gerar APK automaticamente no GitHub Actions (sem Android Studio)

1. Envie o projeto para o **GitHub**.
2. Abra a aba **Actions** → workflow **Build Android APK**.
3. Quando concluir, baixe em **Artifacts**:
   - **`VibeVerse-Debug-APK`** (gerado sempre, pronto para instalar e testar).
   - **`VibeVerse-Release-APK`** e **`VibeVerse-Release-AAB`** (gerados automaticamente quando os 4 secrets abaixo estiverem configurados em **Settings → Secrets and variables → Actions**):
     - `ANDROID_KEYSTORE_BASE64` (conteúdo do `.jks` em base64: `base64 -w 0 release-key.jks`)
     - `ANDROID_KEYSTORE_PASSWORD`
     - `ANDROID_KEY_ALIAS`
     - `ANDROID_KEY_PASSWORD`

---

## 2. Gerar APK localmente (Linha de comando ou Android Studio)

### Preparar ambiente + web + projeto Android
```bash
npm install
npm run android:setup-env   # Linux/Codespaces: instala JDK 21 + Android SDK 36 + local.properties
npm run android:prepare
```

### APK de Debug
```bash
cd android
chmod +x gradlew
./gradlew assembleDebug
```
Saída: `android/app/build/outputs/apk/debug/app-debug.apk`

### APK de Release assinada
1. Gere sua keystore (uma única vez e guarde em local seguro):
```bash
keytool -genkey -v -keystore release-key.jks -alias vibeverse -keyalg RSA -keysize 2048 -validity 10000
```
2. Copie `android/keystore.properties.example` para `android/keystore.properties` e preencha suas senhas (já está no `.gitignore`).
3. Compile:
```bash
cd android
./gradlew assembleRelease   # APK assinado
./gradlew bundleRelease     # AAB para Google Play
```
Ou abra no Android Studio: `npm run cap:open:android` → **Build → Generate Signed Bundle / APK**.

---

## 3. Testar no emulador ou dispositivo físico

```bash
adb devices
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb logcat | grep -E "Capacitor|Chromium|AndroidRuntime"
```
Com o celular conectado via USB (e Depuração USB ativa), você também pode inspecionar o app em `chrome://inspect` no Google Chrome do computador.
