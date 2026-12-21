#!/usr/bin/env bash
set -euo pipefail

# VibeVerse Package Verification Script (Phase 63842)
# Usage: bash scripts/verify-artifact.sh <apk|aab|ipa|hap> <path-to-file> <expected-app-id> [signature-status-label]

KIND="${1:-}"
FILE_PATH="${2:-}"
EXPECTED_ID="${3:-com.vibeverse.camera}"
SIG_LABEL="${4:-unknown}"
ARTIFACT_ROOT="${ARTIFACT_ROOT:-build-artifacts}"
REPORT_DIR="$ARTIFACT_ROOT/reports"
mkdir -p "$REPORT_DIR"

if [ -z "$KIND" ] || [ -z "$FILE_PATH" ]; then
  echo "Usage: verify-artifact.sh <apk|aab|ipa|hap> <file> [app-id] [sig-status]" >&2
  exit 2
fi

if [ ! -f "$FILE_PATH" ]; then
  echo "ERROR: Artifact not found: $FILE_PATH" >&2
  exit 1
fi

SIZE_BYTES=$(wc -c < "$FILE_PATH" | tr -d ' ')
if [ "$SIZE_BYTES" -le 0 ]; then
  echo "ERROR: Artifact is empty (0 bytes): $FILE_PATH" >&2
  exit 1
fi

SHA256=$(sha256sum "$FILE_PATH" | awk '{print $1}')
echo "$SHA256  $(basename "$FILE_PATH")" >> "$REPORT_DIR/SHA256SUMS.txt"

ARCHIVE_VALID="skipped"
STRUCTURE_VALID="skipped"
SIGNATURE_CHECK="not-run"
NOTES=""

if command -v unzip >/dev/null 2>&1; then
  if unzip -tq "$FILE_PATH" >/dev/null 2>&1; then
    ARCHIVE_VALID="valid"
    ENTRIES="$(unzip -Z1 "$FILE_PATH" 2>/dev/null || true)"
  else
    ARCHIVE_VALID="invalid"
    echo "ERROR: Corrupt zip/archive structure: $FILE_PATH" >&2
    exit 1
  fi
fi

case "$KIND" in
  apk)
    if echo "${ENTRIES:-}" | grep -q '^AndroidManifest\.xml$' && echo "${ENTRIES:-}" | grep -q 'classes.*\.dex$'; then
      STRUCTURE_VALID="valid"
    else
      STRUCTURE_VALID="invalid"
      NOTES="Missing AndroidManifest.xml or classes.dex"
    fi
    if command -v apksigner >/dev/null 2>&1; then
      if apksigner verify "$FILE_PATH" >/dev/null 2>&1; then
        SIGNATURE_CHECK="verified"
      else
        SIGNATURE_CHECK="invalid-or-unsigned"
      fi
    elif command -v jarsigner >/dev/null 2>&1; then
      if jarsigner -verify "$FILE_PATH" >/dev/null 2>&1; then
        SIGNATURE_CHECK="verified-v1"
      else
        SIGNATURE_CHECK="unsigned-or-v2-only"
      fi
    fi
    if command -v aapt2 >/dev/null 2>&1; then
      BADGING=$(aapt2 dump badging "$FILE_PATH" 2>/dev/null | head -n 5 || true)
      if echo "$BADGING" | grep -q "name='$EXPECTED_ID'"; then
        NOTES="appId=$EXPECTED_ID verified"
      else
        NOTES="appId check inconclusive"
      fi
    fi
    ;;

  aab)
    if echo "${ENTRIES:-}" | grep -q 'BundleConfig\.pb' && echo "${ENTRIES:-}" | grep -q 'base/manifest/AndroidManifest\.xml'; then
      STRUCTURE_VALID="valid"
    else
      STRUCTURE_VALID="invalid"
      NOTES="Missing BundleConfig.pb or base manifest"
    fi
    if command -v jarsigner >/dev/null 2>&1; then
      if jarsigner -verify "$FILE_PATH" >/dev/null 2>&1; then
        SIGNATURE_CHECK="verified"
      else
        SIGNATURE_CHECK="unsigned"
      fi
    fi
    ;;

  ipa)
    if echo "${ENTRIES:-}" | grep -Eq '^Payload/[^/]+\.app/Info\.plist$'; then
      STRUCTURE_VALID="valid"
      if [ "$(uname -s)" = "Darwin" ] && command -v codesign >/dev/null 2>&1; then
        TMP_DIR="$(mktemp -d)"
        unzip -q "$FILE_PATH" -d "$TMP_DIR"
        APP_PATH="$(find "$TMP_DIR/Payload" -maxdepth 1 -name '*.app' | head -n 1)"
        if [ -n "$APP_PATH" ] && codesign -v --strict "$APP_PATH" >/dev/null 2>&1; then
          SIGNATURE_CHECK="verified"
        else
          SIGNATURE_CHECK="invalid-or-unsigned"
        fi
        if [ -n "$APP_PATH" ] && [ -f "$APP_PATH/Info.plist" ]; then
          PLIST_ID=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$APP_PATH/Info.plist" 2>/dev/null || true)
          NOTES="bundleId=${PLIST_ID:-unknown}"
        fi
        rm -rf "$TMP_DIR"
      fi
    else
      STRUCTURE_VALID="invalid"
      NOTES="Missing Payload/*.app/Info.plist"
    fi
    ;;

  hap)
    if echo "${ENTRIES:-}" | grep -Eq '(^|/)module\.json$' && echo "${ENTRIES:-}" | grep -Eq '(^|/)pack\.info$'; then
      STRUCTURE_VALID="valid"
    else
      STRUCTURE_VALID="invalid"
      NOTES="Missing module.json or pack.info"
    fi
    if [ -n "${HAP_SIGN_TOOL:-}" ] && [ -f "${HAP_SIGN_TOOL:-}" ]; then
      if java -jar "$HAP_SIGN_TOOL" verify-app -inFile "$FILE_PATH" >/dev/null 2>&1; then
        SIGNATURE_CHECK="verified"
      else
        SIGNATURE_CHECK="unsigned-or-invalid"
      fi
    fi
    ;;

  *)
    echo "ERROR: Unsupported artifact kind: $KIND" >&2
    exit 2
    ;;
esac

if [ "$STRUCTURE_VALID" = "invalid" ]; then
  echo "ERROR: Package structure check failed for $FILE_PATH ($NOTES)" >&2
  exit 1
fi

OUT_JSON="$REPORT_DIR/verify-${KIND}.json"
cat > "$OUT_JSON" <<EOF
{
  "kind": "$KIND",
  "fileName": "$(basename "$FILE_PATH")",
  "sizeBytes": $SIZE_BYTES,
  "sha256": "$SHA256",
  "expectedAppId": "$EXPECTED_ID",
  "archiveValid": "$ARCHIVE_VALID",
  "structureValid": "$STRUCTURE_VALID",
  "signatureLabel": "$SIG_LABEL",
  "signatureCheck": "$SIGNATURE_CHECK",
  "notes": "$NOTES",
  "verifiedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF

echo "✓ Verified $KIND: $(basename "$FILE_PATH") ($SIZE_BYTES bytes, sha256=${SHA256:0:12}..., structure=$STRUCTURE_VALID, sig=$SIGNATURE_CHECK)"
