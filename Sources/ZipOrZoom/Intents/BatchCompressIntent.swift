import AppIntents
import Foundation

@available(macOS 13.0, *)
struct BatchCompressIntent: AppIntent {
    static var title: LocalizedStringResource = "Batch Compress Archives"
    static var description = IntentDescription("Compress multiple files or folders into archives in one step.")

    @Parameter(title: "Output Format", default: "zip")
    var formatRawValue: String

    @Parameter(title: "Compression Level", default: 5)
    var compressionLevel: Int

    static var parameterSummary: some ParameterSummary {
        Summary("Batch compress to \(\.$formatRawValue) at level \(\.$compressionLevel)")
    }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        // In a sandboxed context the user must grant access; we open the batch sheet instead
        return .result(dialog: "Open ZipOrZoom and use Tools > Batch Operations to compress multiple archives at once.")
    }
}
