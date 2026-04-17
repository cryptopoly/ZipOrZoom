import AppIntents
import Foundation

@available(macOS 13.0, *)
struct ListArchiveContentsIntent: AppIntent {
    static var title: LocalizedStringResource = "List Archive Contents"
    static var description = IntentDescription(
        "List the files inside an archive without extracting.",
        categoryName: "Archive"
    )
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Archive", description: "Archive file to inspect")
    var archive: IntentFile

    @Parameter(title: "Password", description: "Password for encrypted archives")
    var password: String?

    static var parameterSummary: some ParameterSummary {
        Summary("List contents of \(\.$archive)")
    }

    func perform() async throws -> some IntentResult & ReturnsValue<String> {
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("ZipOrZoom-Intent-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

        let archiveName = archive.filename
        let archiveURL = tempDir.appendingPathComponent(archiveName)
        try archive.data.write(to: archiveURL)

        let items = try await ArchiveService.listContents(of: archiveURL, password: password)

        let listing = items.map { item in
            let sizeStr = item.isDirectory ? "<dir>" : IconProvider.formatSize(item.size)
            return "\(item.path)  (\(sizeStr))"
        }.joined(separator: "\n")

        let summary = "\(items.filter { !$0.isDirectory }.count) file(s), \(items.filter { $0.isDirectory }.count) folder(s)"

        try? FileManager.default.removeItem(at: tempDir)

        return .result(value: "\(summary)\n\n\(listing)")
    }
}
