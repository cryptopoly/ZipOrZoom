import Foundation
import AppKit
import CryptoKit

enum UpdateError: LocalizedError {
    case invalidURL
    case noData
    case checksumMismatch
    case unzipFailed
    case installFailed(String)
    case alreadyUpToDate

    var errorDescription: String? {
        switch self {
        case .invalidURL:        return "Invalid update server URL"
        case .noData:            return "No data received from update server"
        case .checksumMismatch:  return "Downloaded file checksum does not match (possible corruption)"
        case .unzipFailed:       return "Failed to unzip the update package"
        case .installFailed(let msg): return "Install failed: \(msg)"
        case .alreadyUpToDate:   return "Already running the latest version"
        }
    }
}

enum UpdateService {

    private static func normalizeSecureUpdateURL(_ rawURL: String) throws -> URL {
        guard var components = URLComponents(string: rawURL),
              let scheme = components.scheme?.lowercased() else {
            throw UpdateError.invalidURL
        }

        let hostname = components.host?.lowercased()
        let isLocalhost = hostname == "localhost" || hostname == "127.0.0.1" || hostname == "::1"

        if scheme == "https" || (scheme == "http" && isLocalhost) {
            guard let url = components.url else { throw UpdateError.invalidURL }
            return url
        }

        if scheme == "http" {
            components.scheme = "https"
            guard let url = components.url else { throw UpdateError.invalidURL }
            return url
        }

        throw UpdateError.invalidURL
    }

    // MARK: - Check for update

    static func checkForUpdate(serverURL: String) async throws -> UpdateManifest? {
        let baseURL = try normalizeSecureUpdateURL(serverURL)
        let manifestURLString = baseURL.absoluteString.hasSuffix("/")
            ? "\(baseURL.absoluteString)update/latest.json"
            : "\(baseURL.absoluteString)/update/latest.json"

        guard let url = URL(string: manifestURLString) else { throw UpdateError.invalidURL }

        let (data, _) = try await URLSession.shared.data(from: url)
        let manifest = try JSONDecoder().decode(UpdateManifest.self, from: data)

        // Compare versions
        if compareVersions(manifest.version, AppVersion.current) == .orderedDescending {
            return manifest
        }
        return nil
    }

    // MARK: - Download update

    static func downloadUpdate(
        from manifest: UpdateManifest,
        progressHandler: @escaping @Sendable (Double) -> Void
    ) async throws -> URL {
        let downloadURL = try normalizeSecureUpdateURL(manifest.downloadURL)

        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("ziporzoom-update-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

        let zipPath = tempDir.appendingPathComponent("ZipOrZoom.app.zip")

        // Download with progress via URLSession bytes
        let (asyncBytes, response) = try await URLSession.shared.bytes(from: downloadURL)
        let expectedLength = response.expectedContentLength
        var receivedData = Data()
        receivedData.reserveCapacity(expectedLength > 0 ? Int(expectedLength) : 10_000_000)

        for try await byte in asyncBytes {
            receivedData.append(byte)
            if expectedLength > 0 {
                let progress = Double(receivedData.count) / Double(expectedLength)
                progressHandler(min(progress, 1.0))
            }
        }

        guard !receivedData.isEmpty else { throw UpdateError.noData }

        // Verify SHA-256
        let digest = SHA256.hash(data: receivedData)
        let hashString = digest.compactMap { String(format: "%02x", $0) }.joined()
        if hashString != manifest.sha256.lowercased() {
            throw UpdateError.checksumMismatch
        }

        // Write zip to disk
        try receivedData.write(to: zipPath)

        // Unzip using ditto (preserves code signatures + extended attributes)
        let unzipDir = tempDir.appendingPathComponent("app")
        try FileManager.default.createDirectory(at: unzipDir, withIntermediateDirectories: true)

        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        process.arguments = ["-xk", zipPath.path, unzipDir.path]
        try process.run()
        process.waitUntilExit()

        guard process.terminationStatus == 0 else { throw UpdateError.unzipFailed }

        // Find the .app inside the unzipped directory
        let contents = try FileManager.default.contentsOfDirectory(at: unzipDir, includingPropertiesForKeys: nil)
        guard let appBundle = contents.first(where: { $0.pathExtension == "app" }) else {
            throw UpdateError.unzipFailed
        }

        return appBundle
    }

    // MARK: - Install and relaunch

    static func installAndRelaunch(newAppURL: URL) throws {
        // Determine where the current app is installed
        let currentAppURL = Bundle.main.bundleURL

        // If running from Xcode / swift run, the bundle might not be a .app
        guard currentAppURL.pathExtension == "app" else {
            throw UpdateError.installFailed(
                "Cannot self-update when running outside an app bundle. "
                + "Build with build-app.sh first, then run the .app."
            )
        }

        let installPath = currentAppURL.path

        // Launch bash with arguments passed safely via array (not string interpolation)
        // This prevents shell injection from paths with special characters
        let launcher = Process()
        launcher.executableURL = URL(fileURLWithPath: "/bin/bash")
        launcher.arguments = [
            "-c",
            // Use positional parameters $1, $2 to safely reference paths
            "sleep 2; rm -rf \"$1\"; cp -R \"$2\" \"$1\"; open \"$1\"",
            "--",              // end of bash options
            installPath,       // $1 = install path
            newAppURL.path     // $2 = new app path
        ]
        try launcher.run()

        // Terminate the current app
        DispatchQueue.main.async {
            NSApplication.shared.terminate(NSApplication.shared)
        }
    }

    // MARK: - Version comparison

    /// Compares two version strings like "0.1" vs "0.2".
    /// Returns .orderedDescending if `a` is newer than `b`.
    static func compareVersions(_ a: String, _ b: String) -> ComparisonResult {
        let aParts = a.split(separator: ".").compactMap { Int($0) }
        let bParts = b.split(separator: ".").compactMap { Int($0) }
        let maxLen = max(aParts.count, bParts.count)

        for i in 0..<maxLen {
            let aVal = i < aParts.count ? aParts[i] : 0
            let bVal = i < bParts.count ? bParts[i] : 0
            if aVal > bVal { return .orderedDescending }
            if aVal < bVal { return .orderedAscending }
        }
        return .orderedSame
    }
}
