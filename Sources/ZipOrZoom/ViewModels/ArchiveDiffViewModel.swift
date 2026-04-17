import SwiftUI

@MainActor
class ArchiveDiffViewModel: ObservableObject {
    @Published var leftURL: URL? = nil
    @Published var rightURL: URL? = nil
    @Published var diffResult: ArchiveDiffResult? = nil
    @Published var isComputing: Bool = false
    @Published var errorMessage: String? = nil

    var canCompare: Bool { leftURL != nil && rightURL != nil }

    func chooseLeft() {
        if let url = pickArchive() { leftURL = url; diffResult = nil }
    }

    func chooseRight() {
        if let url = pickArchive() { rightURL = url; diffResult = nil }
    }

    func compare() async {
        guard let l = leftURL, let r = rightURL else { return }
        isComputing = true
        errorMessage = nil
        diffResult = nil
        do {
            diffResult = try await ArchiveDiffService.diff(left: l, right: r)
        } catch {
            errorMessage = error.localizedDescription
        }
        isComputing = false
    }

    private func pickArchive() -> URL? {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = false
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        return panel.runModal() == .OK ? panel.url : nil
    }
}
