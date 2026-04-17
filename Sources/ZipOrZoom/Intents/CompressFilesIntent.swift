import AppIntents
import Foundation

@available(macOS 13.0, *)
struct CompressFilesIntent: AppIntent {
    static var title: LocalizedStringResource = "Compress Files"
    static var description = IntentDescription(
        "Compress files into an archive using ZipOrZoom.",
        categoryName: "Archive"
    )
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Files", description: "Files to compress")
    var files: [IntentFile]

    @Parameter(title: "Archive Name", description: "Name of the output archive (without extension)")
    var archiveName: String

    @Parameter(title: "Format", description: "Archive format to use", default: .zip)
    var format: ArchiveFormatEntity

    @Parameter(title: "Compression Level", description: "0 (store) to 9 (best)", default: 6)
    var compressionLevel: Int

    static var parameterSummary: some ParameterSummary {
        Summary("Compress \(\.$files) to \(\.$format) named \(\.$archiveName)")
    }

    func perform() async throws -> some IntentResult & ReturnsValue<IntentFile> {
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("ZipOrZoom-Intent-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

        var sourceURLs: [URL] = []
        for file in files {
            let fileURL = tempDir.appendingPathComponent(file.filename)
            try file.data.write(to: fileURL)
            sourceURLs.append(fileURL)
        }

        let destDir = tempDir

        let archiveFormat = format.toArchiveFormat()
        let ext = archiveFormat.primaryExtension
        let archiveURL = destDir.appendingPathComponent("\(archiveName).\(ext)")

        let options = CreateArchiveOptions(
            format: archiveFormat,
            compressionLevel: compressionLevel
        )
        try await ArchiveService.createArchive(at: archiveURL, from: sourceURLs, options: options)

        let resultData = try Data(contentsOf: archiveURL)
        let resultFile = IntentFile(data: resultData, filename: archiveURL.lastPathComponent)

        // Clean up temp files
        try? FileManager.default.removeItem(at: tempDir)

        return .result(value: resultFile)
    }
}
