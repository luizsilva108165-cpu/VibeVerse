#!/usr/bin/env bash
set -euo pipefail

# VibeVerse Shared Build Preparation Pipeline (Phase 63842)
# Runs type checking, automated unit tests, Vite production build, HarmonyOS asset sync,
# and writes factual build metadata into build-artifacts/reports/shared-prep.json.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ARTIFACT_ROOT="${ARTIFACT_ROOT:-$ROOT_DIR/build-artifacts}"
REPORT_DIR="$ARTIFACT_ROOT/reports"
mkdir -p "$REPORT_DIR"

SKIP_INSTALL="${SKIP_INSTALL:-false}"
SKIP_TESTS="${SKIP_TESTS:-false}"
SYNC_CAPACITOR="${SYNC_CAPACITOR:-false}"
BUILD_TYPE="${BUILD_TYPE:-debug}"
APP_VERSION="${APP_VERSION:-$(node -p "require('./package.json').version" 2>/dev/null || echo '1.0.0')}"
BUILD_NUMBER="${BUILD_NUMBER:-1}"
GIT_COMMIT="${GITHUB_SHA:-$(git rev-parse HEAD 2>/dev/null || echo 'unavailable-no-git')}"
GIT_BRANCH="${GITHUB_REF_NAME:-$(git branch --show-current 2>/dev/null || echo 'unavailable-no-git')}"

echo "=== VibeVerse Shared Build Preparation ==="
echo "Version: $APP_VERSION ($BUILD_NUMBER) | Type: $BUILD_TYPE"
echo "Branch: $GIT_BRANCH | Commit: $GIT_COMMIT"
echo "Node: $(node -v) | npm: $(npm -v)"

if [ "$SKIP_INSTALL" != "true" ]; then
  if [ -f "package-lock.json" ]; then
    echo "-> Installing dependencies cleanly via npm ci..."
    npm ci --legacy-peer-deps
  else
    echo "-> package-lock.json not found; installing via npm install --legacy-peer-deps..."
    npm install --legacy-peer-deps
  fi
fi

echo "-> Running TypeScript type check (npx tsc --noEmit)..."
TSC_STATUS="pass"
npx tsc --noEmit || { TSC_STATUS="fail"; exit 1; }

TEST_STATUS="skipped"
if [ "$SKIP_TESTS" != "true" ]; then
  echo "-> Running automated unit tests..."
  TEST_FILES=$(find src/__tests__ -name '*.test.ts' 2>/dev/null | sort | tr '\n' ' ')
  if [ -n "$TEST_FILES" ]; then
    if npx tsx --test $TEST_FILES; then
      TEST_STATUS="pass"
    else
      TEST_STATUS="fail"
      exit 1
    fi
  else
    TEST_STATUS="none-found"
  fi
fi

echo "-> Building production web bundle (npm run build)..."
npm run build
rm -f dist/VibeVerse.apk

if [ ! -f "dist/index.html" ]; then
  echo "ERROR: dist/index.html missing after Vite build." >&2
  exit 1
fi

echo "-> Syncing HarmonyOS ArkWeb rawfile/dist assets..."
bash scripts/sync-harmonyos.sh

if [ "$SYNC_CAPACITOR" = "android" ]; then
  echo "-> Syncing Capacitor Android assets..."
  npx cap sync android
elif [ "$SYNC_CAPACITOR" = "ios" ]; then
  echo "-> Syncing Capacitor iOS assets..."
  npx cap sync ios
elif [ "$SYNC_CAPACITOR" = "all" ]; then
  echo "-> Syncing Capacitor Android and iOS assets..."
  npx cap sync android
  npx cap sync ios
fi

DIST_FILES=$(find dist -type f | wc -l | tr -d ' ')
DIST_BYTES=$(du -sb dist 2>/dev/null | awk '{print $1}' || du -sk dist | awk '{print $1 * 1024}')
NODE_VER="$(node -v)"
NPM_VER="$(npm -v)"
NOW_ISO="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

cat > "$REPORT_DIR/shared-prep.json" <<EOF
{
  "appName": "VibeVerse",
  "appId": "com.vibeverse.camera",
  "versionName": "$APP_VERSION",
  "buildNumber": "$BUILD_NUMBER",
  "buildType": "$BUILD_TYPE",
  "gitBranch": "$GIT_BRANCH",
  "gitCommit": "$GIT_COMMIT",
  "generatedAt": "$NOW_ISO",
  "nodeVersion": "$NODE_VER",
  "npmVersion": "$NPM_VER",
  "typeCheck": "$TSC_STATUS",
  "tests": "$TEST_STATUS",
  "webBuild": "pass",
  "distFileCount": $DIST_FILES,
  "distSizeBytes": $DIST_BYTES,
  "harmonyAssetsSynced": true
}
EOF

echo "✓ Shared preparation complete ($DIST_FILES files, $DIST_BYTES bytes)."
