import Foundation

enum SplitArchiveService {

    /// Split an existing archive file into chunks
    static func split(archiveURL: URL, chunkSizeBytes: Int64) async throws -> [URL] {
        let splitURL = URL(fileURLWithPath: "/usr/bin/split")
        let outputDir = archiveURL.deletingLastPathComponent()
        let baseName = archiveURL.lastPathComponent
        let prefix = outputDir.appendingPathComponent(baseName + ".part").path

        let result = try await ProcessRunner.run(
            executableURL: splitURL,
            arguments: ["-b", "\(chunkSizeBytes)", archiveURL.path, prefix]
        )
        guard result.succeeded else {
            throw ArchiveError.splitFailed(result.stderr)
        }

        // split creates files like: prefixaa, prefixab, prefixac, ...
        let contents = try FileManager.default.contentsOfDirectory(
            at: outputDir, includingPropertiesForKeys: nil
        )
        return contents
            .filter { $0.lastPathComponent.hasPrefix(baseName + ".part") }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
    }

    /// Join split parts back into a single archive
    static func join(parts: [URL], outputURL: URL) async throws {
        let catURL = URL(fileURLWithPath: "/bin/cat")
        let sortedParts = parts.sorted { $0.lastPathComponent < $1.lastPathComponent }

        let result = try await ProcessRunner.runRaw(
            executableURL: catURL,
            arguments: sortedParts.map { $0.path }
        )
        guard result.succeeded else {
            throw ArchiveError.splitFailed(result.stderr)
        }
        try result.stdoutData.write(to: outputURL)
    }

    /// Parse split size string like "10 MB" into bytes
    static func parseSplitSize(_ value: String, unit: SplitUnit) -> Int64 {
        let numericValue = Int64(value) ?? 10
        switch unit {
        case .kilobytes: return numericValue * 1_024
        case .megabytes: return numericValue * 1_048_576
        case .gigabytes: return numericValue * 1_073_741_824
        }
    }

    enum SplitUnit: String, CaseIterable {
        case kilobytes = "KB"
        case megabytes = "MB"
        case gigabytes = "GB"
    }
}
