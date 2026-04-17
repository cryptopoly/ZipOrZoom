import SwiftUI

@MainActor
class ArchiveTimelineViewModel: ObservableObject {
    @Published var versions: [ArchiveVersion] = []
    @Published var isLoading: Bool = false
    @Published var selectedVersion: ArchiveVersion? = nil
    @Published var diffResult: ArchiveDiffResult? = nil
    @Published var isDiffing: Bool = false
    @Published var errorMessage: String? = nil

    private var currentArchiveURL: URL?

    func load(for archiveURL: URL) async {
        currentArchiveURL = archiveURL
        isLoading = true
        versions = await ArchiveVersionService.findVersions(for: archiveURL)
        // Load item counts lazily
        for idx in versions.indices {
            let url = versions[idx].url
            let count = (try? await ArchiveService.listContents(of: url))?.count
            versions[idx].itemCount = count
        }
        isLoading = false
    }

    func openVersion(_ version: ArchiveVersion) {
        NSWorkspace.shared.open(version.url)
    }

    func compareWithCurrent(_ version: ArchiveVersion) async {
        guard let current = currentArchiveURL else { return }
        isDiffing = true
        diffResult = nil
        do {
            diffResult = try await ArchiveDiffService.diff(left: current, right: version.url)
        } catch {
            errorMessage = error.localizedDescription
        }
        isDiffing = false
    }
}
