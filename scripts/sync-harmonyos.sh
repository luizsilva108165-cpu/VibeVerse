#!/usr/bin/env bash
set -euo pipefail

# Syncs the compiled VibeVerse React + TypeScript + Vite web bundle (`dist/`)
# into HarmonyOS Stage Model ArkWeb `rawfile/dist/`, excluding Android artifacts.
# Does NOT modify Android or iOS projects.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
TARGET_DIR="$ROOT_DIR/harmonyos/entry/src/main/rawfile/dist"

if [ ! -d "$DIST_DIR" ] || [ ! -f "$DIST_DIR/index.html" ]; then
  echo "Error: dist/index.html not found. Run 'npm run build' first." >&2
  exit 1
fi

rm -rf "$TARGET_DIR"
mkdir -p "$TARGET_DIR"

cp -R "$DIST_DIR/." "$TARGET_DIR/"
rm -f "$TARGET_DIR/VibeVerse.apk"

echo "Synced dist/ -> harmonyos/entry/src/main/rawfile/dist/ (excluded VibeVerse.apk)."
