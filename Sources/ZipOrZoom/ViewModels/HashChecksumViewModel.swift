import SwiftUI
import AppKit

@MainActor
class HashChecksumViewModel: ObservableObject {
    @Published var fileURLs: [URL] = []
    @Published var selectedAlgorithms: Set<HashAlgorithm> = [.sha256]
    @Published var results: [FileHashResult] = []
    @Published var isRunning: Bool = false
    @Published var errorMessage: String? = nil
    @Published var statusMessage: String = "Add files to compute checksums"

    var canCompute: Bool {
        !fileURLs.isEmpty && !selectedAlgorithms.isEmpty
    }

    func addFiles() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        if panel.runModal() == .OK {
            let newURLs = panel.urls.filter { url in !fileURLs.contains(url) }
            fileURLs.append(contentsOf: newURLs)
        }
    }

    func removeFile(at offsets: IndexSet) {
        fileURLs.remove(atOffsets: offsets)
        results.removeAll()
    }

    func clearAll() {
        fileURLs.removeAll()
        results.removeAll()
        errorMessage = nil
        statusMessage = "Add files to compute checksums"
    }

    func computeHashes() async {
        guard canCompute else { return }
        isRunning = true
        errorMessage = nil
        results = []
        statusMessage = "Computing hashes..."

        do {
            let computed = try await HashChecksumService.computeHashes(for: fileURLs, algorithms: selectedAlgorithms)
            results = computed
            statusMessage = "\(computed.count) hash(es) computed"
        } catch {
            errorMessage = error.localizedDescription
            statusMessage = "Failed"
        }
        isRunning = false
    }

    func copyHash(_ result: FileHashResult) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(result.hash, forType: .string)
    }

    func copyAllResults() {
        let text = results.map { "\($0.algorithm.displayName)  \($0.fileName)  \($0.hash)" }.joined(separator: "\n")
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
    }

    func toggleAlgorithm(_ algo: HashAlgorithm) {
        if selectedAlgorithms.contains(algo) {
            // Keep at least one selected
            if selectedAlgorithms.count > 1 {
                selectedAlgorithms.remove(algo)
            }
        } else {
            selectedAlgorithms.insert(algo)
        }
    }
}
