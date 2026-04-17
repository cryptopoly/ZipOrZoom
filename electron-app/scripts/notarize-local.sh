#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <artifact-path> [artifact-path ...]" >&2
  echo "Example: $0 release/ZipOrZoom-0.1.0-arm64.dmg" >&2
  exit 1
fi

PROFILE="${NOTARY_KEYCHAIN_PROFILE:-ZipOrZoomNotary}"

if ! command -v xcrun >/dev/null 2>&1; then
  echo "xcrun is required to notarize macOS artifacts." >&2
  exit 1
fi

echo "Using keychain profile: ${PROFILE}"

for artifact in "$@"; do
  if [ ! -f "$artifact" ]; then
    echo "Artifact not found: ${artifact}" >&2
    exit 1
  fi

  echo "Submitting ${artifact} for notarization..."
  xcrun notarytool submit "${artifact}" --keychain-profile "${PROFILE}" --wait

  echo "Stapling ${artifact}..."
  xcrun stapler staple "${artifact}"

  echo "Validating ${artifact}..."
  xcrun stapler validate "${artifact}"
done
