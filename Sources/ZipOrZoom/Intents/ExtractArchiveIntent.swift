import AppIntents
import Foundation

@available(macOS 13.0, *)
struct ExtractArchiveIntent: AppIntent {
    static var title: LocalizedStringResource = "Extract Archive"
    static var description = IntentDescription(
        "Extract files from an archive using ZipOrZoom.",
        categoryName: "Archive"
    )
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Archive", description: "Archive file to extract")
    var archive: IntentFile

    @Parameter(title: "Password", description: "Password for encrypted archives")
    var password: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Extract \(\.$archive)")
    }

    func perform() async throws -> some IntentResult & ReturnsValue<[IntentFile]> {
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("ZipOrZoom-Intent-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

        // Write archive to temp
        let archiveName = archive.filename
        let archiveURL = tempDir.appendingPathComponent(archiveName)
        try archive.data.write(to: archiveURL)

        // Extract
        let extractDir = tempDir.appendingPathComponent("extracted")
        let options = ExtractOptions(
            destinationURL: extractDir,
            password: password
        )
        try await ArchiveService.extract(url: archiveURL, options: options)

        // Collect extracted files
        var resultFiles: [IntentFile] = []
        let enumerator = FileManager.default.enumerator(at: extractDir, includingPropertiesForKeys: nil)
        while let fileURL = enumerator?.nextObject() as? URL {
            var isDir: ObjCBool = false
            FileManager.default.fileExists(atPath: fileURL.path, isDirectory: &isDir)
            if !isDir.boolValue {
                let data = try Data(contentsOf: fileURL)
                resultFiles.append(IntentFile(data: data, filename: fileURL.lastPathComponent))
            }
        }

        // Clean up
        try? FileManager.default.removeItem(at: tempDir)

        return .result(value: resultFiles)
    }
}
