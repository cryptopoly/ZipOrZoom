<div align="center">

# ZipOrZoom 📦

### An open-source archive manager for macOS, Windows, and Linux

**Create and extract ZIP, 7-Zip, RAR, and TAR-family archives, with batch operations, watch folders, split volumes, and checksums.**

[![Download Latest](https://img.shields.io/github/v/release/cryptopoly/ZipOrZoom?label=Download&color=7c3aed)](https://github.com/cryptopoly/ZipOrZoom/releases/latest)
[![Platforms](https://img.shields.io/badge/Platforms-macOS%20%7C%20Windows%20%7C%20Linux-3b82f6)](https://github.com/cryptopoly/ZipOrZoom/releases/latest)
[![MIT License](https://img.shields.io/badge/License-MIT-brightgreen)](#license)

[**Download**](https://github.com/cryptopoly/ZipOrZoom/releases/latest) · [**Report Issues**](https://github.com/cryptopoly/ZipOrZoom/issues)

</div>

---

> **Status:** early development (Electron app v0.2.0). Expect rough edges. The Electron app (Electron + React + TypeScript) is the product on macOS, Windows, and Linux.
> On macOS it also includes a Finder right-click menu and a Quick Look preview for archives.

---

## What is ZipOrZoom?

ZipOrZoom is a free, open-source archive manager built with Electron. It is a front end for command-line archive tools plus some built-in handling for ZIP and TAR.

- **Formats** — ZIP, 7z, RAR, TAR, TAR.GZ / BZ2 / XZ / ZST / BR / LZ4, and single-file GZ / BZ2 / XZ / ZST / BR / LZ4
- **Batch operations** — run an operation over many files at once
- **Compression presets** — save and reuse compression settings
- **Watch folders** — files that land in a watched folder are archived automatically (format, level and destination are set per folder)
- **Checksums** — MD5, SHA-1, SHA-256, SHA-512, CRC32
- **Split & join** — split an archive into `.part001`, `.part002`, ... pieces and join them again
- **Self-extracting archives** — see the caveats below
- **Archive diff** — list entries added, removed, or modified between two archives
- **Archive versions** — find other versions of an archive in the same folder (by name)
- **Benchmark & estimator** — compare formats on your own files
- **Health dashboard** and **duplicate detection** (same size, then content sample)
- **Local-first** — no accounts and no telemetry. The only network call is the optional update check.

---

## Quick Install

**[Download the latest release](https://github.com/cryptopoly/ZipOrZoom/releases/latest)**, then check [Requirements](#requirements) for the external tools you may need.

| Platform | File | Notes |
|----------|------|-------|
| **macOS (Apple Silicon, Intel)** | `.dmg` / `.zip` | Separate arm64 and x64 builds. The release workflow signs and notarizes when Apple credentials are set. |
| **Windows (x64, ia32)** | `.exe` (NSIS installer), portable `.exe` (x64) | Not code-signed, so SmartScreen will warn |
| **Linux (x64, ARM64)** | `.AppImage`, `.deb` | AppImage needs `chmod +x` |

On macOS the app includes two extensions:

- **Finder menu:** right-click files for "Compress with ZipOrZoom", or archives for "Extract Here with ZipOrZoom" and "Open in ZipOrZoom". The whole selection is passed to the app, which asks you to confirm before it compresses or extracts. Turn it on in System Settings > General > Login Items & Extensions (Finder section).
- **Quick Look:** press Space on a zip, 7z, rar, tar, tar.gz, tar.bz2, tar.xz or tar.zst file in Finder to see its file list. Large or slow archives show a note instead; open them in the app.

---

## Requirements

ZipOrZoom calls external tools for some formats. **7-Zip is bundled with the desktop app** (7-Zip 26.06, GNU LGPL; license in the app resources), so you only need to install the other tools. A system 7-Zip is used only if the bundled copy is missing.

| Need | Tool | macOS | Windows | Linux |
|------|------|-------|---------|-------|
| 7z archives, encrypted ZIP (AES-256) | 7-Zip | bundled | bundled | bundled |
| Read RAR | `unrar` | `brew install unrar` | WinRAR / `unrar` | `sudo apt install unrar` |
| Create RAR | `rar` | `brew install rar` | WinRAR | `sudo apt install rar` |
| zstd / lz4 / brotli TAR and single files | `zstd`, `lz4`, `brotli` | `brew install zstd lz4 brotli` | not tested | `sudo apt install zstd lz4 brotli` |

- **RAR creation needs the proprietary `rar` tool, which requires a paid RAR/WinRAR licence.** Without it you can still read RAR files.
- Plain ZIP and TAR (gzip, bzip2, xz) use the system `zip`/`unzip`/`tar`. These ship with macOS and most Linux distributions; Windows support has not been verified.
- Package names vary by distribution; the Linux and Windows commands above are hints, not tested install instructions.

---

## Features

### Formats

| Format | Read | Write | Notes |
|--------|------|-------|-------|
| ZIP | yes | yes | Password-protected ZIP is AES-256 and needs 7-Zip |
| 7-Zip | yes | yes | Needs 7-Zip. Solid option; password also encrypts file names |
| RAR | yes | yes | Needs `unrar` to read, `rar` to write (paid licence). Solid and recovery-record options |
| TAR | yes | yes | Also TAR.GZ / BZ2 / XZ / ZST / BR / LZ4 |
| GZ / BZ2 / XZ / ZST / BR / LZ4 | yes | yes | Single-file compression |
| SFX | no | yes | See below |

ISO and CAB are not supported.

### Watch Folders
Point ZipOrZoom at a folder. Files that land there are archived using that folder's rule (output format, compression level, destination). Waits for a file to stop changing (about 2 seconds) before archiving.

### Checksums
MD5, SHA-1, SHA-256, SHA-512, and CRC32 for any file. No sidecar files are written.

### Split & Join
Split an archive into fixed-size pieces named `<archive>.part001`, `.part002`, and so on, and join them back. This is a plain byte split, not a native multi-volume ZIP/7z/RAR set.

### Self-Extracting Archives
Works from ZIP archives only.

- **Windows:** a 7-Zip `.exe` self-extractor (needs 7-Zip to create)
- **macOS / Linux:** a `.sh` shell script that needs `bash` and `unzip` on the recipient's machine. It is not a double-clickable binary.

### Archive Diff
Compares two archives by entry path and shows added, removed, and modified entries. There is no rename detection and no rollback.

### Encryption
- **ZIP:** AES-256 via 7-Zip
- **7z:** password with encrypted file names (`-mhe=on`)
- **RAR:** password via the `rar` tool
- Passwords are not stored. There is no keychain integration.

---

## Building from Source

```bash
cd electron-app
npm install
npm run dev       # Dev mode with live reload
npm run start     # Run the built app
```

### Package for Distribution

```bash
npm run package          # Current platform
npm run package:mac      # macOS (notarized if Apple credentials are set)
npm run package:win      # Windows
npm run package:linux    # Linux (AppImage + .deb)
```

Output is written to `electron-app/release/`.

### macOS Finder and Quick Look Extensions

The extensions are small Swift app extensions in `FinderExtension/` and `QuickLookExtension/`, with shared code in `Sources/ArchiveListing` (`swift test` runs its tests). `npm run package:mac` builds them with `scripts/build-mac-extensions.sh` (needs Xcode or the Command Line Tools) and embeds them in `ZipOrZoom.app/Contents/PlugIns`; `scripts/sign-mac.cjs` signs them with their own sandbox entitlements. The Finder extension hands the selection to the app through a `ziporzoom://` URL; the Quick Look extension lists archives with its own copy of the bundled 7-Zip.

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

---

## Troubleshooting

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
Install `unrar` (see [Requirements](#requirements)). Password-protected RAR archives with encrypted file names may not list correctly with some `unrar` versions; this is a known issue.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| App | Electron, React 18, TypeScript |
| State management | Zustand |
| File watching | chokidar |
| Persistence | electron-store |
| Build & HMR | Vite |
| Packaging | electron-builder |
| macOS Finder / Quick Look extensions | Swift, Swift Package Manager (tests) |

---

## Project Structure

```
electron-app/               # The app
  src/
    main/                   # Main process: IPC, archive ops, watchers
    preload/                # Context bridge
    renderer/               # React UI
  scripts/                  # Packaging and notarization helpers
  electron-builder.yml

FinderExtension/            # macOS Finder menu extension (Swift)
QuickLookExtension/         # macOS Quick Look preview extension (Swift)
Sources/ArchiveListing/     # Code shared by the extensions
Tests/ArchiveListingTests/
Package.swift               # For `swift test`; the extensions are built by electron-app/scripts

.github/workflows/
  release.yml               # Tag-triggered release build
```

---

## System Requirements

| Platform | Minimum Version |
|----------|----------------|
| **macOS** | 13 Ventura or later |
| **Linux** | A distribution that runs Electron. The AppImage updates itself; `.deb` installs are updated by downloading the new release |
| **Windows** | Windows 10 or later |

Minimum OS versions are not tested per release; these are the current best guess.

---

## Support ZipOrZoom

ZipOrZoom is free, open source, and built independently. If it saves you time or makes your workflow better, consider supporting development:

- **⭐ [Star this repo](https://github.com/cryptopoly/ZipOrZoom)** — helps with visibility and discovery
- **☕ [Buy Me a Coffee](https://www.buymeacoffee.com/cryptoraptor)** — quick one-time support
- **💜 [PayPal Donate](https://www.paypal.com/donate/?hosted_button_id=K9URV2944ZZGU)** — one-time or recurring
- **🐛 [Report issues](https://github.com/cryptopoly/ZipOrZoom/issues)** — bug reports and feature requests welcome
- **📢 [Share on Twitter](https://twitter.com/intent/tweet?text=ZipOrZoom%20%E2%80%94%20a%20modern%20archive%20manager%20for%20macOS%2C%20Windows%2C%20and%20Linux.%20ZIP%2C%20RAR%2C%207z%2C%20TAR%20%2B%20batch%20ops%2C%20watch%20folders%2C%20checksums.%20Free%20%26%20open%20source.%20%F0%9F%93%A6&url=https://github.com/cryptopoly/ZipOrZoom)** — spread the word

---

## License

This project is licensed under the [MIT License](LICENSE).

---

<div align="center">

**[🚀 Download Now](https://github.com/cryptopoly/ZipOrZoom/releases/latest)** · **[⭐ Star on GitHub](https://github.com/cryptopoly/ZipOrZoom)** · **[🐛 Report Issues](https://github.com/cryptopoly/ZipOrZoom/issues)**

Made with 📦 by [cryptopoly](https://github.com/cryptopoly)

</div>
