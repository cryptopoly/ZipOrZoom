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

# Generate app icon from SF Symbol (uses AppKit via swift script)
ICON_SCRIPT=$(mktemp /tmp/ziporzoom_icon.XXXXXX.swift)
cat > "${ICON_SCRIPT}" << 'ICONEOF'
import AppKit

let sizes: [(CGFloat, String)] = [
    (16, "icon_16x16"),
    (32, "icon_16x16@2x"),
    (32, "icon_32x32"),
    (64, "icon_32x32@2x"),
    (128, "icon_128x128"),
    (256, "icon_128x128@2x"),
    (256, "icon_256x256"),
    (512, "icon_256x256@2x"),
    (512, "icon_512x512"),
    (1024, "icon_512x512@2x"),
]

let iconsetPath = CommandLine.arguments[1]

for (size, name) in sizes {
    let image = NSImage(size: NSSize(width: size, height: size))
    image.lockFocus()

    // Background - rounded rectangle
    let bgRect = NSRect(x: size * 0.05, y: size * 0.05, width: size * 0.9, height: size * 0.9)
    let bgPath = NSBezierPath(roundedRect: bgRect, xRadius: size * 0.18, yRadius: size * 0.18)

    // Gradient background
    let gradient = NSGradient(colors: [
        NSColor(red: 0.2, green: 0.5, blue: 0.95, alpha: 1.0),
        NSColor(red: 0.15, green: 0.35, blue: 0.85, alpha: 1.0)
    ])!
    gradient.draw(in: bgPath, angle: -90)

    // Draw archive box symbol
    let white = NSColor.white
    white.setFill()
    white.setStroke()

    let cx = size / 2
    let cy = size / 2

    // Box body
    let boxW = size * 0.45
    let boxH = size * 0.35
    let boxRect = NSRect(x: cx - boxW/2, y: cy - boxH/2 - size * 0.04, width: boxW, height: boxH)
    let boxPath = NSBezierPath(roundedRect: boxRect, xRadius: size * 0.03, yRadius: size * 0.03)
    boxPath.lineWidth = size * 0.025
    boxPath.stroke()

    // Box lid (trapezoid top)
    let lidPath = NSBezierPath()
    let lidY = boxRect.maxY
    let lidH = size * 0.12
    lidPath.move(to: NSPoint(x: boxRect.minX, y: lidY))
    lidPath.line(to: NSPoint(x: boxRect.minX + size * 0.05, y: lidY + lidH))
    lidPath.line(to: NSPoint(x: boxRect.maxX - size * 0.05, y: lidY + lidH))
    lidPath.line(to: NSPoint(x: boxRect.maxX, y: lidY))
    lidPath.close()
    lidPath.lineWidth = size * 0.025
    lidPath.stroke()

    // Center clasp on box
    let claspW = size * 0.1
    let claspH = size * 0.06
    let claspRect = NSRect(x: cx - claspW/2, y: cy - claspH/2 - size * 0.04, width: claspW, height: claspH)
    let claspPath = NSBezierPath(roundedRect: claspRect, xRadius: size * 0.015, yRadius: size * 0.015)
    claspPath.lineWidth = size * 0.02
    claspPath.stroke()

    // App name text below box
    let fontSize = size * 0.065
    let font = NSFont.boldSystemFont(ofSize: fontSize)
    let attrs: [NSAttributedString.Key: Any] = [
        .font: font,
        .foregroundColor: NSColor.white
    ]
    let text = "HoneyIShrunk" as NSString
    let textSize = text.size(withAttributes: attrs)
    let textPoint = NSPoint(x: cx - textSize.width / 2, y: cy - boxH/2 - size * 0.04 - textSize.height - size * 0.03)
    text.draw(at: textPoint, withAttributes: attrs)

    image.unlockFocus()

    if let tiff = image.tiffRepresentation,
       let bitmap = NSBitmapImageRep(data: tiff),
       let png = bitmap.representation(using: .png, properties: [:]) {
        let filePath = "\(iconsetPath)/\(name).png"
        try? png.write(to: URL(fileURLWithPath: filePath))
    }
}
ICONEOF

ICONSET_DIR=$(mktemp -d)/ZipOrZoom.iconset
mkdir -p "${ICONSET_DIR}"

if swiftc -framework AppKit "${ICON_SCRIPT}" -o /tmp/ziporzoom_icon_gen 2>/dev/null; then
    /tmp/ziporzoom_icon_gen "${ICONSET_DIR}" 2>/dev/null || true
    if iconutil -c icns "${ICONSET_DIR}" -o "${APP_BUNDLE}/Contents/Resources/AppIcon.icns" 2>/dev/null; then
        echo "App icon generated."
        # Add icon reference to Info.plist
        /usr/libexec/PlistBuddy -c "Add :CFBundleIconFile string AppIcon" "${APP_BUNDLE}/Contents/Info.plist" 2>/dev/null || true
    fi
    rm -f /tmp/ziporzoom_icon_gen
fi
rm -f "${ICON_SCRIPT}"
rm -rf "$(dirname "${ICONSET_DIR}")"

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
