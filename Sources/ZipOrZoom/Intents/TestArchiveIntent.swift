import AppIntents
import Foundation

@available(macOS 13.0, *)
struct TestArchiveIntent: AppIntent {
    static var title: LocalizedStringResource = "Test Archive Integrity"
    static var description = IntentDescription("Verify that an archive is not corrupted.")

    @Parameter(title: "Archive Path")
    var archivePath: String

    static var parameterSummary: some ParameterSummary {
        Summary("Test integrity of \(\.$archivePath)")
    }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let url = URL(fileURLWithPath: archivePath)
        guard FileManager.default.fileExists(atPath: url.path) else {
            throw $archivePath.needsValueError("Archive file not found at the given path.")
        }
        do {
            let result = try await ArchiveService.testArchive(at: url, password: nil)
            if result.success {
                return .result(dialog: "✅ \(url.lastPathComponent) passed integrity check.")
            } else {
                return .result(dialog: "❌ \(url.lastPathComponent) has errors: \(result.output)")
            }
        } catch {
            return .result(dialog: "Test failed: \(error.localizedDescription)")
        }
    }
}
