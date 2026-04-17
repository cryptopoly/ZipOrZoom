#!/bin/bash
set -euo pipefail

APP_NAME="ZipOrZoom"
BUNDLE_ID="com.ziporzoom.app"
QL_BUNDLE_ID="com.ziporzoom.app.quicklook"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_BUNDLE="${SCRIPT_DIR}/${APP_NAME}.app"

# The swift package target name (matches Package.swift)
SWIFT_TARGET="ZipOrZoom"

# Parse arguments
BUILD_CONFIG="debug"
INSTALL=false
for arg in "$@"; do
    case "$arg" in
        --release) BUILD_CONFIG="release" ;;
        --install) INSTALL=true ;;
        --help)
            echo "Usage: $0 [--release] [--install]"
            echo "  --release   Build with optimizations"
            echo "  --install   Copy app to /Applications after building"
            exit 0
            ;;
    esac
done

echo "Building ZipOrZoom (${BUILD_CONFIG})..."

# Build the main executable
if [ "$BUILD_CONFIG" = "release" ]; then
    swift build -c release 2>&1
    BUILD_DIR="${SCRIPT_DIR}/.build/release"
else
    swift build 2>&1
    BUILD_DIR="${SCRIPT_DIR}/.build/debug"
fi

echo "Creating app bundle..."

# Clean previous bundle
rm -rf "${APP_BUNDLE}"

# Create directory structure
mkdir -p "${APP_BUNDLE}/Contents/MacOS"
mkdir -p "${APP_BUNDLE}/Contents/Resources"

# Copy executable (SPM names it after the target, not the app)
cp "${BUILD_DIR}/${SWIFT_TARGET}" "${APP_BUNDLE}/Contents/MacOS/${APP_NAME}"

# Copy Info.plist and inject version from AppVersion.swift
cp "${SCRIPT_DIR}/Info.plist" "${APP_BUNDLE}/Contents/"
VERSION=$(grep 'static let current' "${SCRIPT_DIR}/Sources/ZipOrZoom/Models/AppVersion.swift" | sed 's/.*"\(.*\)".*/\1/')
BUILD_NUM=$(grep 'static let build' "${SCRIPT_DIR}/Sources/ZipOrZoom/Models/AppVersion.swift" | sed 's/.*= *\([0-9]*\).*/\1/')
if [ -n "$VERSION" ]; then
    /usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $VERSION" "${APP_BUNDLE}/Contents/Info.plist"
    echo "Version set to ${VERSION}"
fi
if [ -n "$BUILD_NUM" ]; then
    /usr/libexec/PlistBuddy -c "Set :CFBundleVersion $BUILD_NUM" "${APP_BUNDLE}/Contents/Info.plist"
fi

# Create PkgInfo
echo -n "APPL????" > "${APP_BUNDLE}/Contents/PkgInfo"

# App icon: copy the canonical ZipOrZoom icon from electron-app/build.
# If missing, rebuild it from the mark SVG via scripts/build-app-icon.cjs.
CANONICAL_ICNS="${SCRIPT_DIR}/electron-app/build/icon.icns"
if [ ! -f "${CANONICAL_ICNS}" ] && [ -x "$(command -v node)" ] && [ -f "${SCRIPT_DIR}/electron-app/scripts/build-app-icon.cjs" ]; then
    (cd "${SCRIPT_DIR}/electron-app" && node ./scripts/build-app-icon.cjs) || true
fi
if [ -f "${CANONICAL_ICNS}" ]; then
    cp "${CANONICAL_ICNS}" "${APP_BUNDLE}/Contents/Resources/AppIcon.icns"
    /usr/libexec/PlistBuddy -c "Add :CFBundleIconFile string AppIcon" "${APP_BUNDLE}/Contents/Info.plist" 2>/dev/null || true
    echo "App icon copied from ${CANONICAL_ICNS}."
else
    echo "Warning: canonical AppIcon.icns not found at ${CANONICAL_ICNS}; skipping icon embed."
fi

# Build Quick Look extension if possible
echo "Building Quick Look extension..."
QL_EXT="${APP_BUNDLE}/Contents/PlugIns/ZipOrZoomQuickLook.appex"
mkdir -p "${QL_EXT}/Contents/MacOS"

# Detect architecture
ARCH=$(uname -m)
if [ "$ARCH" = "arm64" ]; then
    TARGET="arm64-apple-macos13.0"
else
    TARGET="x86_64-apple-macos13.0"
fi

# Try to build the Quick Look extension
if swiftc \
    -target "${TARGET}" \
    -parse-as-library \
    -emit-library \
    -module-name ZipOrZoomQuickLook \
    -framework QuickLookUI \
    -framework Foundation \
    -o "${QL_EXT}/Contents/MacOS/ZipOrZoomQuickLook" \
    "${SCRIPT_DIR}/QuickLookExtension/PreviewProvider.swift" 2>/dev/null; then

    cp "${SCRIPT_DIR}/QuickLookExtension/Info.plist" "${QL_EXT}/Contents/"
    echo -n "XPC!????" > "${QL_EXT}/Contents/PkgInfo"

    # Ad-hoc sign the extension
    codesign --force --sign - --generate-entitlement-der "${QL_EXT}" 2>/dev/null || true
    echo "Quick Look extension built and embedded."
else
    echo "Quick Look extension build skipped (requires Xcode Command Line Tools)."
    rm -rf "${QL_EXT}"
fi

# Build Finder Sync extension if possible
echo "Building Finder Sync extension..."
FINDER_EXT="${APP_BUNDLE}/Contents/PlugIns/ZipOrZoomFinder.appex"
mkdir -p "${FINDER_EXT}/Contents/MacOS"

if swiftc \
    -target "${TARGET}" \
    -parse-as-library \
    -module-name ZipOrZoomFinder \
    -framework FinderSync \
    -framework AppKit \
    -framework Foundation \
    -o "${FINDER_EXT}/Contents/MacOS/ZipOrZoomFinder" \
    "${SCRIPT_DIR}/FinderExtension/FinderSync.swift" 2>/dev/null; then

    cp "${SCRIPT_DIR}/FinderExtension/Info.plist" "${FINDER_EXT}/Contents/"
    echo -n "XPC!????" > "${FINDER_EXT}/Contents/PkgInfo"
    codesign --force --sign - --generate-entitlement-der "${FINDER_EXT}" 2>/dev/null || true
    echo "Finder Sync extension built and embedded."
else
    echo "Finder Sync extension build skipped (requires Xcode Command Line Tools)."
    rm -rf "${FINDER_EXT}"
fi

# Ad-hoc code sign the main app
codesign --force --sign - --generate-entitlement-der "${APP_BUNDLE}" 2>/dev/null || true

echo ""
echo "Build complete: ${APP_BUNDLE}"
echo ""

# Install to /Applications if requested
if [ "$INSTALL" = true ]; then
    echo "Installing to /Applications..."
    if [ -d "/Applications/${APP_NAME}.app" ]; then
        rm -rf "/Applications/${APP_NAME}.app"
    fi
    cp -R "${APP_BUNDLE}" /Applications/
    echo "Installed to /Applications/${APP_NAME}.app"
    echo ""
    echo "Registering with Launch Services..."
    /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "/Applications/${APP_NAME}.app" 2>/dev/null || true
    echo "Done. ZipOrZoom is ready to use."
else
    echo "To install: $0 --install"
    echo "To run now: open ${APP_BUNDLE}"
fi
