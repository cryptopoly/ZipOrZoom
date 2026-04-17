import SwiftUI

@MainActor
class RecompressionViewModel: ObservableObject {
    @Published var isRecompressing: Bool = false
    @Published var progress: String = ""
    @Published var lastOutputURL: URL? = nil
    @Published var errorMessage: String? = nil
    @Published var targetFormat: ArchiveFormat? = nil

    func recompress(sourceURL: URL, toFormat: ArchiveFormat) async {
        isRecompressing = true
        progress = "Converting to \(toFormat.displayName)…"
        errorMessage = nil
        lastOutputURL = nil
        do {
            let output = try await RecompressionService.recompress(sourceURL: sourceURL, toFormat: toFormat)
            lastOutputURL = output
            progress = "Done → \(output.lastPathComponent)"
        } catch {
            errorMessage = error.localizedDescription
            progress = ""
        }
        isRecompressing = false
    }
}
