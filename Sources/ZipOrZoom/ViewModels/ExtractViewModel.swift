import SwiftUI

@MainActor
class ExtractViewModel: ObservableObject {
    @Published var destinationURL: URL
    @Published var overwriteExisting: Bool = true
    @Published var preservePermissions: Bool = true
    @Published var openAfterExtraction: Bool = true
    @Published var isExtracting: Bool = false
    @Published var progress: String = ""
    @Published var errorMessage: String? = nil

    let archiveURL: URL
    let selectedPaths: [String]
    let password: String?

    init(archiveURL: URL, selectedPaths: [String] = [], password: String? = nil) {
        self.archiveURL = archiveURL
        self.selectedPaths = selectedPaths
        self.password = password
        self.destinationURL = archiveURL.deletingLastPathComponent()
    }

    func browseDestination() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        if panel.runModal() == .OK, let url = panel.url {
            destinationURL = url
        }
    }

    func extract() async -> Bool {
        isExtracting = true
        errorMessage = nil
        progress = "Extracting..."

        do {
            let options = ExtractOptions(
                destinationURL: destinationURL,
                password: password,
                overwriteExisting: overwriteExisting,
                preservePermissions: preservePermissions,
                selectedPaths: selectedPaths.isEmpty ? nil : selectedPaths
            )
            try await ArchiveService.extract(url: archiveURL, options: options)
            progress = "Done!"

            if openAfterExtraction {
                NSWorkspace.shared.open(destinationURL)
            }

            isExtracting = false
            return true
        } catch {
            errorMessage = error.localizedDescription
            progress = ""
            isExtracting = false
            return false
        }
    }
}
