import AppIntents
import Foundation

@available(macOS 13.0, *)
struct GetArchiveInfoIntent: AppIntent {
    static var title: LocalizedStringResource = "Get Archive Info"
    static var description = IntentDescription(
        "Get detailed information about an archive file.",
        categoryName: "Archive"
    )
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Archive", description: "Archive file to inspect")
    var archive: IntentFile

    static var parameterSummary: some ParameterSummary {
        Summary("Get info about \(\.$archive)")
    }

    func perform() async throws -> some IntentResult & ReturnsValue<String> {
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("ZipOrZoom-Intent-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

        let archiveName = archive.filename
        let archiveURL = tempDir.appendingPathComponent(archiveName)
        try archive.data.write(to: archiveURL)

        guard let format = ArchiveFormat.detect(from: archiveURL) else {
            try? FileManager.default.removeItem(at: tempDir)
            return .result(value: "Unsupported archive format")
        }

        let items = try await ArchiveService.listContents(of: archiveURL)
        let meta = ArchiveMetadata.build(from: items, format: format, fileURL: archiveURL, isPasswordProtected: false)

        let archiveSize = (try? FileManager.default.attributesOfItem(atPath: archiveURL.path)[.size] as? Int64) ?? 0

        var info = """
        Format: \(meta.format.displayName)
        Files: \(meta.totalFiles)
        Folders: \(meta.totalDirectories)
        Uncompressed: \(IconProvider.formatSize(meta.totalUncompressedSize))
        Compressed: \(IconProvider.formatSize(meta.totalCompressedSize))
        Archive size: \(IconProvider.formatSize(archiveSize))
        """

        if let ratio = meta.compressionRatio {
            info += "\nRatio: \(Int(ratio * 100))%"
        }

        try? FileManager.default.removeItem(at: tempDir)

        return .result(value: info)
    }
}
