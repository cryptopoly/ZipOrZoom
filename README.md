<div align="center">

# ZipOrZoom 📦

### The Modern Archive Manager for macOS, Windows, and Linux

**Fast, native archive creation and extraction — ZIP, RAR, 7-Zip, TAR, and more — with batch operations, watch folders, split volumes, checksums, and Finder integration.**

[![Download Latest](https://img.shields.io/github/v/release/cryptopoly/ZipOrZoom?label=Download&color=7c3aed)](https://github.com/cryptopoly/ZipOrZoom/releases/latest)
[![Platforms](https://img.shields.io/badge/Platforms-macOS%20%7C%20Windows%20%7C%20Linux-3b82f6)](https://github.com/cryptopoly/ZipOrZoom/releases/latest)
[![MIT License](https://img.shields.io/badge/License-MIT-brightgreen)](#license)

[**🚀 Download Now**](https://github.com/cryptopoly/ZipOrZoom/releases/latest) · [**🐛 Report Issues**](https://github.com/cryptopoly/ZipOrZoom/issues) · [**⭐ Star This Repo**](https://github.com/cryptopoly/ZipOrZoom)

</div>

---

> **🛠️ Built with** Swift + SwiftUI for the native macOS app, and Electron + React + TypeScript for the cross-platform build.
> Open source. Free forever. No accounts, no telemetry, no cloud dependency.

---

## What is ZipOrZoom?

ZipOrZoom is a **free, open-source archive manager** that replaces Archive Utility, The Unarchiver, 7-Zip, and WinRAR with a single, fast, modern app. It ships as a native SwiftUI application on macOS and as a cross-platform Electron build on Windows and Linux — same features, same keyboard shortcuts, same keyboard-first workflow.

### The Problem

- 📦 **Built-in OS archivers are slow, limited, and silent** — no progress, no ratio preview, no RAR support
- 🧩 **Power tools are fragmented** — 7-Zip on Windows, Keka on macOS, unzip on Linux; none cover every format
- 🔁 **No automation** — batch jobs, watch folders, and repeatable recipes don't exist in most GUI tools
- 🕵️ **No visibility** — was the archive built correctly? Is it corrupt? What changed between two versions?

### The Solution

- ✅ **Ten-plus formats, one app** — ZIP, RAR, 7z, TAR, GZ, BZ2, XZ, ZSTD, LZ4, SFX, ISO, CAB
- ✅ **Batch operations & recipes** — save any workflow as a replayable one-click recipe
- ✅ **Watch folders** — drop a file in, ZipOrZoom compresses, renames, and moves it for you
- ✅ **Built-in checksums** — MD5, SHA-1, SHA-256, SHA-512, xxHash — verify every archive before and after
- ✅ **Split & join** — break huge archives into multi-part volumes; rejoin with or without ZipOrZoom
- ✅ **Self-extracting archives** — ship a single double-clickable binary for macOS, Windows, or Linux
- ✅ **Archive diff & versioning** — see what changed, roll back without rebuilding
- ✅ **Benchmark & estimator** — compare formats on your own files before you commit
- ✅ **Finder + Quick Look integration** on macOS — right-click to compress, preview archives inline
- ✅ **Local-first** — files never leave your machine; the only network call is an optional update check

---

## ⚡ Quick Install

### Download Pre-Built Release (Recommended)

**[📥 Download the latest release](https://github.com/cryptopoly/ZipOrZoom/releases/latest)**

| Platform | File | Notes |
|----------|------|-------|
| 🍎 **macOS (Apple Silicon)** | `.dmg` (arm64) | Drag to Applications · Signed & notarized |
| 🍎 **macOS (Intel)** | `.dmg` (x64) | Drag to Applications · Signed & notarized |
| 🐧 **Linux (x64)** | `.AppImage` · `.deb` · `.rpm` | AppImage needs `chmod +x` |
| 🐧 **Linux (ARM64)** | `.deb` (arm64) | `sudo dpkg -i` |
| 🪟 **Windows (x64)** | `.exe` (NSIS installer) | Code-signed installer |

---

## 🎯 Features

### 📦 Multi-Format Support
Read and write every major archive and compression format with smart defaults and correct Unicode handling across platforms.

| Format | Read | Write | Notes |
|--------|------|-------|-------|
| ZIP | ✅ | ✅ | AES-256 encryption |
| 7-Zip | ✅ | ✅ | Ultra / solid / encrypted |
| RAR | ✅ | ✅ | RAR5, solid, recovery records |
| TAR | ✅ | ✅ | Streaming, no tmp files |
| GZ / BZ2 / XZ | ✅ | ✅ | Full GNU compatibility |
| ZSTD / LZ4 | ✅ | ✅ | Modern fast compression |
| SFX | — | ✅ | Cross-OS self-extractors |
| ISO / CAB | ✅ | — | Read-only |

### 🎬 Batch Operations & Recipes
Save any workflow as a reusable recipe — format, preset, destination, naming rules, and post-actions. Replay against thousands of files in one click.

```
recipe: nightly-backup → 7z · ultra · split 1 GB · sha-256 · move to NAS
```

Recipes support variable substitution, conditional steps, retries, and per-step notifications. Export as `.zozrecipe` to share with your team.

### 👁️ Watch Folders
Point ZipOrZoom at any folder on disk. Every file that lands there gets compressed, renamed, checksummed, and moved according to your rules. Great for screenshot archives, build outputs, and log rotation.

- File stability detection (waits until copies finish)
- Per-folder rule configuration
- Ignore patterns for temp files and system metadata
- Notifications on completion or failure

### 🔐 Integrity & Checksums
Verify archive integrity before and after compression. Every format supports:

- **MD5 / SHA-1 / SHA-256 / SHA-512** — standard digests
- **xxHash** — ultra-fast 64-bit hash for large files
- **Per-file hashes inside the archive** — detect corruption at the entry level
- **Digest stamps** — optionally emit `.sha256` sidecar files for every outgoing archive

### ✂️ Split & Join
Break massive archives into neat multi-part volumes for email, cloud, or USB. Rejoin them anywhere — the join tool works on any volume set, whether ZipOrZoom created it or not.

- Configurable split sizes (KB / MB / GB / custom)
- Cross-platform volume naming (`.001`, `.z01`, `.part01.rar`)
- Recovery-record support for RAR5 multi-volume sets

### 🚀 Self-Extracting Archives
Ship an archive as a single double-clickable executable for macOS, Windows, or Linux. No recipient install required — just run the file.

### 📊 Benchmark & Compression Estimator
Compare formats on your own files before you commit. See real-world speed, ratio, and CPU cost side-by-side on your hardware — no guessing.

### 🔀 Archive Diff & Versioning
Compare two archives to see exactly what changed — added, removed, modified, renamed. Maintain a local version history so you can roll back an archive without rebuilding it.

```
+ 12 added   ~ 3 modified   − 1 removed
```

### 🩺 Health Dashboard
Scan your archive library for corruption, duplicates, password failures, or orphaned split volumes — all in one view. Run it nightly to catch silent rot before you need a backup.

### 🧬 Duplicate Detection
Spot duplicate files across archives before you compress. By name, size, or content hash — your call. Saves storage and keeps archives lean.

### 🔒 Encryption
- **AES-256** for ZIP and 7z (SHA-256 key derivation on 7z)
- **RAR5 encrypted headers** for RAR writes
- **OS keychain integration** — optionally remember passwords in macOS Keychain, Windows Credential Manager, or libsecret

### 🍎 macOS-Native Integrations
- **Finder extension** — right-click any file or folder to compress; right-click any archive to extract
- **Quick Look extension** — preview archive contents inline in Finder without opening the app
- **Shortcuts support** — drive ZipOrZoom from Siri Shortcuts and automations
- **Universal binary** — native performance on Apple Silicon and Intel

### 🔌 Format Plugins
Power users can add custom format handlers via the `FormatPluginManager`. Drop a plugin bundle in, restart, and your format becomes first-class inside the app.

---

## 🛠️ Building from Source

### Native macOS App (Swift)

Requires Swift 5.9+ and macOS 13+.

```bash
# Debug build
./build-app.sh

# Optimised build
./build-app.sh --release

# Build and install to /Applications
./build-app.sh --install

# Run without installing
open ZipOrZoom.app
```

The build script compiles via Swift Package Manager, creates the `.app` bundle, generates the app icon, builds the Quick Look extension, and ad-hoc code-signs everything.

### Electron App (Cross-Platform)

```bash
cd electron-app
npm install
```

#### Development

```bash
npm run dev       # Dev mode with live reload
npm run start     # Run the built app
```

#### Package for Distribution

```bash
npm run package          # Current platform
npm run package:mac      # macOS (signed + notarized if creds are set)
npm run package:win      # Windows
npm run package:linux    # Linux (AppImage + .deb + .rpm)
```

Output is written to `electron-app/release/`.

### Release Workflow

The GitHub Actions release workflow lives at `.github/workflows/release.yml`.

- Runs on tags that match `v*`
- Can be triggered manually from GitHub Actions with `workflow_dispatch`
- Builds Electron packages on macOS, Windows, and Linux
- On a tag push, creates a draft GitHub release and uploads the packaged binaries

To trigger a release:

```bash
git tag v0.1.0
git push origin v0.1.0
```

### macOS Signing & Notarization Secrets

In GitHub, go to `Settings → Secrets and variables → Actions → New repository secret` and add:

- `APPLE_ID` — your Apple ID email
- `APPLE_APP_SPECIFIC_PASSWORD` — an app-specific password from Apple ID settings
- `APPLE_TEAM_ID` — your Apple Developer Team ID
- `CSC_LINK` — your `Developer ID Application` certificate as base64, or a `file://` / HTTPS URL to the `.p12`
- `CSC_KEY_PASSWORD` — the password for the `.p12` certificate

### Local macOS Notarization

Automatic notarization during packaging with repo-local secrets:

```bash
cd electron-app
cp env.local.example env.local
# Edit env.local with your real values
npm ci
npm run package:mac
```

`npm run package`, `npm run package:mac`, `npm run package:win`, and `npm run package:linux` auto-load `electron-app/env.local` when present. Existing environment variables still win, so GitHub Actions secrets continue to work unchanged.

Manual notarization of an already-signed artifact:

```bash
cd electron-app
xcrun notarytool store-credentials "ZipOrZoomNotary" \
  --apple-id "$APPLE_ID" \
  --team-id "$APPLE_TEAM_ID" \
  --password "$APPLE_APP_SPECIFIC_PASSWORD"

npm run notarize:local -- release/ZipOrZoom-0.1.0-arm64.dmg
```

`npm run notarize:local -- …` submits the artifact, waits for the notarization result, staples the ticket, and validates the staple. The artifact must already be signed before you notarize it.

---

## 🐛 Troubleshooting

### macOS: "App is damaged and can't be opened"
```bash
xattr -dr com.apple.quarantine /Applications/ZipOrZoom.app
```

### Linux: AppImage won't run
```bash
chmod +x ZipOrZoom-*.AppImage
./ZipOrZoom-*.AppImage
```

### Windows: SmartScreen warning
Click **More info → Run anyway**.

### RAR archives fail to extract
Some RAR archives use proprietary extensions (RAR5 encrypted headers, obfuscation). Make sure you're on the latest ZipOrZoom release — RAR support is updated with each version.

---

## 🏗️ Tech Stack

| Layer | Technology |
|-------|------------|
| macOS app | Swift 5.9+, SwiftUI, Swift Package Manager |
| macOS Finder extension | FinderSync API |
| macOS Quick Look | QuickLookThumbnailing / Quick Look Preview |
| Cross-platform app | Electron 28 |
| UI framework | React 18 |
| Language | TypeScript (end-to-end) |
| State management | Zustand |
| File watching | chokidar |
| Persistence | electron-store |
| Build & HMR | Vite |
| Packaging | electron-builder |

---

## 📁 Project Structure

```
Sources/ZipOrZoom/          # Native macOS app (Swift)
  AppDelegate.swift
  ZipOrZoomApp.swift
  Models/                   # ArchiveFormat, ArchiveItem, ArchiveOptions, …
  ViewModels/
  Views/
  Services/                 # ArchiveService, BatchOperationService,
                            # WatchFolderService, HashChecksumService, …
  Intents/                  # Siri Shortcuts integration

FinderExtension/            # Finder context-menu extension
QuickLookExtension/         # Quick Look archive previews
Package.swift               # Swift Package Manager manifest
ZipOrZoom.entitlements
build-app.sh                # Build + sign + notarize script

electron-app/               # Cross-platform Electron build
  src/
    main/                   # Main process — IPC, archive ops, watchers
    preload/                # Context bridge
    renderer/               # React UI
  scripts/                  # Packaging and notarization helpers
  electron-builder.yml
  env.local.example

.github/workflows/          # CI + release workflows
```

---

## 💻 System Requirements

| Platform | Minimum Version |
|----------|----------------|
| **macOS** | 13 Ventura or later (Apple Silicon or Intel) |
| **Linux** | glibc 2.28+ (Ubuntu 20.04+ / Debian 10+ / Fedora 36+) |
| **Windows** | Windows 10 or later, x64 |

---

## ❤️ Support ZipOrZoom

ZipOrZoom is free, open source, and built independently. If it saves you time or makes your workflow better, consider supporting development:

- **⭐ [Star this repo](https://github.com/cryptopoly/ZipOrZoom)** — helps with visibility and discovery
- **☕ [Buy Me a Coffee](https://www.buymeacoffee.com/cryptoraptor)** — quick one-time support
- **💜 [PayPal Donate](https://www.paypal.com/donate/?hosted_button_id=K9URV2944ZZGU)** — one-time or recurring
- **🐛 [Report issues](https://github.com/cryptopoly/ZipOrZoom/issues)** — bug reports and feature requests welcome
- **📢 [Share on Twitter](https://twitter.com/intent/tweet?text=ZipOrZoom%20%E2%80%94%20a%20modern%20archive%20manager%20for%20macOS%2C%20Windows%2C%20and%20Linux.%20ZIP%2C%20RAR%2C%207z%2C%20TAR%20%2B%20batch%20ops%2C%20watch%20folders%2C%20checksums.%20Free%20%26%20open%20source.%20%F0%9F%93%A6&url=https://github.com/cryptopoly/ZipOrZoom)** — spread the word

---

## 📜 License

This project is licensed under the [MIT License](LICENSE).

---

<div align="center">

**[🚀 Download Now](https://github.com/cryptopoly/ZipOrZoom/releases/latest)** · **[⭐ Star on GitHub](https://github.com/cryptopoly/ZipOrZoom)** · **[🐛 Report Issues](https://github.com/cryptopoly/ZipOrZoom/issues)**

Made with 📦 by [cryptopoly](https://github.com/cryptopoly)

</div>
