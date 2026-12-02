#!/bin/bash
# Builds the macOS Finder Sync and Quick Look extensions (universal arm64 +
# x86_64) into build/native/PlugIns/*.appex. electron-builder copies them into
# ZipOrZoom.app/Contents/PlugIns (mac.extraFiles) and scripts/sign-mac.cjs signs
# them with the app's identity. Here they get an ad-hoc signature so a local
# build works without one.
#
# Needs Xcode or the Command Line Tools (swiftc, lipo, codesign) and the bundled
# 7-Zip (npm run fetch:7zip -- --platform darwin).
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_DIR="$(cd "${APP_DIR}/.." && pwd)"
OUT_DIR="${APP_DIR}/build/native/PlugIns"
WORK_DIR="${APP_DIR}/build/native/extensions-work"
LISTING_SRC=("${REPO_DIR}"/Sources/ArchiveListing/*.swift)
MIN_MACOS="12.0"
ARCHS=(arm64 x86_64)

VERSION="$(node -p "require('${APP_DIR}/package.json').version")"
SDK="$(xcrun --sdk macosx --show-sdk-path)"

rm -rf "${OUT_DIR}" "${WORK_DIR}"
mkdir -p "${OUT_DIR}" "${WORK_DIR}"

# compile <module> <output> <frameworks...> -- <sources...>
compile() {
  local module="$1" output="$2"; shift 2
  local frameworks=() sources=()
  while [ "$1" != "--" ]; do frameworks+=(-framework "$1"); shift; done
  shift
  sources=("$@")
  local slices=()
  for arch in "${ARCHS[@]}"; do
    local slice="${WORK_DIR}/${module}-${arch}"
    xcrun swiftc -O -parse-as-library -application-extension \
      -module-name "${module}" \
      -target "${arch}-apple-macos${MIN_MACOS}" -sdk "${SDK}" \
      -Xlinker -e -Xlinker _NSExtensionMain \
      "${frameworks[@]}" \
      -o "${slice}" "${sources[@]}"
    slices+=("${slice}")
  done
  lipo -create "${slices[@]}" -output "${output}"
}

# bundle <source dir> <appex name>
bundle() {
  local src="$1" name="$2"
  local appex="${OUT_DIR}/${name}.appex"
  mkdir -p "${appex}/Contents/MacOS"
  sed "s/__VERSION__/${VERSION}/g" "${src}/Info.plist" > "${appex}/Contents/Info.plist"
  plutil -lint -s "${appex}/Contents/Info.plist"
  echo "${appex}"
}

adhoc_sign() {
  codesign --force --sign - --options runtime --entitlements "$@"
}

echo "Building Quick Look extension (${VERSION})..."
QL_APPEX="$(bundle "${REPO_DIR}/QuickLookExtension" ZipOrZoomQuickLook)"
compile ZipOrZoomQuickLook "${QL_APPEX}/Contents/MacOS/ZipOrZoomQuickLook" \
  Foundation QuickLookUI UniformTypeIdentifiers -- \
  "${REPO_DIR}/QuickLookExtension/PreviewProvider.swift" "${LISTING_SRC[@]}"

# The preview lists archives with a 7zz inside its own bundle (QuickLook.entitlements
# allows running exactly that file). Universal so one appex fits both builds.
SEVEN_ZIP_SLICES=()
for arch in arm64 x64; do
  candidate="${APP_DIR}/vendor/7zip/darwin-${arch}/7zz"
  [ -f "${candidate}" ] && SEVEN_ZIP_SLICES+=("${candidate}")
done
if [ "${#SEVEN_ZIP_SLICES[@]}" -eq 0 ]; then
  echo "Bundled 7-Zip not found. Run: npm run fetch:7zip -- --platform darwin" >&2
  exit 1
fi
if [ "${#SEVEN_ZIP_SLICES[@]}" -lt 2 ]; then
  echo "Warning: only one 7zz architecture found; the preview works on that architecture only." >&2
fi
lipo -create "${SEVEN_ZIP_SLICES[@]}" -output "${QL_APPEX}/Contents/MacOS/7zz"
chmod 755 "${QL_APPEX}/Contents/MacOS/7zz"
mkdir -p "${QL_APPEX}/Contents/Resources"
cp "$(dirname "${SEVEN_ZIP_SLICES[0]}")/License.txt" "${QL_APPEX}/Contents/Resources/7-Zip-License.txt"

echo "Building Finder extension (${VERSION})..."
FINDER_APPEX="$(bundle "${REPO_DIR}/FinderExtension" ZipOrZoomFinder)"
compile ZipOrZoomFinder "${FINDER_APPEX}/Contents/MacOS/ZipOrZoomFinder" \
  Foundation AppKit FinderSync -- \
  "${REPO_DIR}/FinderExtension/FinderSync.swift" \
  "${REPO_DIR}/Sources/ArchiveListing/ArchiveNames.swift" \
  "${REPO_DIR}/Sources/ArchiveListing/HandOffURL.swift"

adhoc_sign "${REPO_DIR}/QuickLookExtension/SevenZipHelper.entitlements" --identifier com.ziporzoom.app.quicklook.7zz "${QL_APPEX}/Contents/MacOS/7zz"
adhoc_sign "${REPO_DIR}/QuickLookExtension/QuickLook.entitlements" "${QL_APPEX}"
adhoc_sign "${REPO_DIR}/FinderExtension/FinderExtension.entitlements" "${FINDER_APPEX}"

rm -rf "${WORK_DIR}"
echo "Extensions ready in ${OUT_DIR}"
