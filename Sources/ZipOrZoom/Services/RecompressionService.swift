import Foundation

enum RecompressionService {
    /// Extract archive to temp dir, recompress in new format, return output URL.
    static func recompress(
        sourceURL: URL,
        toFormat: ArchiveFormat,
        compressionLevel: Int = 6
    ) async throws -> URL {
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("ZipOrZoom-recompress-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

        defer { try? FileManager.default.removeItem(at: tempDir) }

        // Extract source archive
        let extractOptions = ExtractOptions(destinationURL: tempDir, overwriteExisting: true)
        try await ArchiveService.extract(url: sourceURL, options: extractOptions)

        // Enumerate extracted contents
        let extracted = (try? FileManager.default.contentsOfDirectory(
            at: tempDir, includingPropertiesForKeys: nil
        )) ?? []
        guard !extracted.isEmpty else {
            throw ArchiveError.creationFailed("Nothing extracted from source archive")
        }

        // Build output URL beside original
        let baseName = sourceURL.deletingPathExtension().lastPathComponent
        let outputURL = sourceURL.deletingLastPathComponent()
            .appendingPathComponent("\(baseName).\(toFormat.primaryExtension)")

        // Create in new format
        let createOptions = CreateArchiveOptions(
            format: toFormat,
            compressionLevel: compressionLevel
        )
        try await ArchiveService.createArchive(at: outputURL, from: extracted, options: createOptions)
        return outputURL
    }
}
