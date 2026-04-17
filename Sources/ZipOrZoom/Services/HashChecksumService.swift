import Foundation

enum HashChecksumService {

    // MARK: - Compute hashes for files (Feature 9)

    /// Compute hashes for the given files using 7-Zip's `h` command.
    /// Runs each algorithm separately so results map cleanly back to files.
    static func computeHashes(for urls: [URL], algorithms: Set<HashAlgorithm>) async throws -> [FileHashResult] {
        guard !urls.isEmpty, !algorithms.isEmpty else { return [] }

        var allResults: [FileHashResult] = []
        for algorithm in algorithms.sorted(by: { $0.rawValue < $1.rawValue }) {
            let results = try await SevenZipHandler.computeHash(for: urls, algorithm: algorithm)
            allResults.append(contentsOf: results)
        }
        return allResults
    }

    // MARK: - macOS native SHA256 fallback (no 7z required)

    /// Compute SHA-256 using CryptoKit — used as a fallback if 7z is not installed.
    static func sha256Native(for url: URL) throws -> String {
        let data = try Data(contentsOf: url)
        var digest = [UInt8](repeating: 0, count: 32)
        data.withUnsafeBytes { bytes in
            _ = CC_SHA256(bytes.baseAddress, CC_LONG(data.count), &digest)
        }
        return digest.map { String(format: "%02X", $0) }.joined()
    }
}

// Link CryptoKit's CC_SHA256 via CommonCrypto — available on all macOS versions
import CommonCrypto
