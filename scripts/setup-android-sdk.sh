#!/usr/bin/env bash
set -euo pipefail

# Installs Temurin JDK 21 + Android SDK (API 36, Build-Tools 36.0.0, Platform-Tools)
# and configures android/local.properties for local APK builds.

JDK_DIR="${JDK_DIR:-$HOME/.local/jdk-21}"
ANDROID_HOME="${ANDROID_HOME:-$HOME/.local/android-sdk}"

mkdir -p "$HOME/.local" "$ANDROID_HOME/cmdline-tools"

if [ ! -x "$JDK_DIR/bin/javac" ]; then
  echo "→ Downloading OpenJDK 21 (Temurin)..."
  curl -fsSL "https://api.adoptium.net/v3/binary/latest/21/ga/linux/x64/jdk/hotspot/normal/eclipse" -o /tmp/temurin-21.tar.gz
  rm -rf "$JDK_DIR"
  mkdir -p "$JDK_DIR"
  tar -xzf /tmp/temurin-21.tar.gz -C "$JDK_DIR" --strip-components=1
  rm -f /tmp/temurin-21.tar.gz
fi

if [ ! -x "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" ]; then
  echo "→ Downloading Android SDK command-line tools..."
  curl -fsSL "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip" -o /tmp/cmdline-tools.zip
  rm -rf /tmp/cmdline-extract "$ANDROID_HOME/cmdline-tools/latest"
  unzip -q /tmp/cmdline-tools.zip -d /tmp/cmdline-extract
  mv /tmp/cmdline-extract/cmdline-tools "$ANDROID_HOME/cmdline-tools/latest"
  rm -rf /tmp/cmdline-tools.zip /tmp/cmdline-extract
fi

export JAVA_HOME="$JDK_DIR"
export ANDROID_HOME="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

echo "→ Accepting SDK licenses and installing platform-tools, android-36, build-tools;36.0.0..."
yes | sdkmanager --sdk_root="$ANDROID_HOME" --licenses >/dev/null 2>&1 || true
sdkmanager --sdk_root="$ANDROID_HOME" "platform-tools" "platforms;android-36" "build-tools;36.0.0"

echo "sdk.dir=$ANDROID_HOME" > android/local.properties

echo "✓ Environment ready:"
echo "  JAVA_HOME=$JAVA_HOME"
echo "  ANDROID_HOME=$ANDROID_HOME"
echo "  Run: npm run android:prepare && (cd android && ./gradlew assembleDebug)"
