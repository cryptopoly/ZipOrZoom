# ZipOrZoom

A file archive manager available as a native macOS app (Swift) and a cross-platform Electron app.

## Support ZipOrZoom

- [Buy Me a Coffee](https://www.buymeacoffee.com/cryptoraptor)
- [PayPal Donation](https://www.paypal.com/donate/?hosted_button_id=K9URV2944ZZGU)

## Native macOS App (Swift)

Requires Swift 5.9+ and macOS 13+.

```bash
# Build (debug)
./build-app.sh

# Build with optimizations
./build-app.sh --release

# Build and install to /Applications
./build-app.sh --install

# Run without installing
open ZipOrZoom.app
```

The build script compiles via Swift Package Manager, creates the `.app` bundle, generates the app icon, builds the Quick Look extension, and ad-hoc code-signs everything.

## Electron App (Cross-Platform)

```bash
cd electron-app
npm install
```

### Development

```bash
npm run dev       # Dev mode with live reload
npm run start     # Run the built app
```

### Package for Distribution

```bash
npm run package          # Current platform
npm run package:mac      # macOS
npm run package:win      # Windows
npm run package:linux    # Linux
```

## GitHub Release Workflow

The Electron release workflow lives at `.github/workflows/release.yml`.

- It runs on tags that match `v*`
- It can also be started manually from GitHub Actions with `workflow_dispatch`
- It builds Electron packages on macOS, Windows, and Linux
- On a tag push, it creates a draft GitHub release and uploads the packaged binaries

To trigger a release:

```bash
git tag v0.1.0
git push origin v0.1.0
```

## GitHub Secrets For macOS Signing And Notarization

In GitHub, go to `Settings -> Secrets and variables -> Actions -> New repository secret` and add:

- `APPLE_ID`: your Apple ID email address
- `APPLE_APP_SPECIFIC_PASSWORD`: the app-specific password from Apple ID settings
- `APPLE_TEAM_ID`: your Apple Developer Team ID
- `CSC_LINK`: your `Developer ID Application` certificate as base64 text, or a `file://` / HTTPS URL to the `.p12`
- `CSC_KEY_PASSWORD`: the password for the `.p12` certificate in `CSC_LINK`

The macOS release job uses those exact secret names.

## Local macOS Notarization

Automatic notarization during packaging with repo-local secrets:

```bash
cd electron-app
cp env.local.example env.local
# Edit env.local with your real values
npm ci
npm run package:mac
```

`npm run package`, `npm run package:mac`, `npm run package:win`, and `npm run package:linux` now auto-load `electron-app/env.local` if it exists. They also still support `electron-app/.env.local` for shell-based setups. Existing environment variables still win, so GitHub Actions secrets continue to work unchanged.

If the certificate and Apple credentials are valid, Electron Builder will sign and notarize the macOS artifacts during `npm run package:mac`.

Manual notarization of an existing signed artifact:

```bash
cd electron-app
xcrun notarytool store-credentials "ZipOrZoomNotary" \
  --apple-id "$APPLE_ID" \
  --team-id "$APPLE_TEAM_ID" \
  --password "$APPLE_APP_SPECIFIC_PASSWORD"

npm run notarize:local -- release/ZipOrZoom-0.1.0-arm64.dmg
```

`npm run notarize:local -- ...` submits the artifact, waits for the notarization result, staples the ticket, and validates the staple. The artifact must already be signed before you notarize it.
