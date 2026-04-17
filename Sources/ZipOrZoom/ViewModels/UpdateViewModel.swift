import SwiftUI

@MainActor
class UpdateViewModel: ObservableObject {
    @Published var isChecking = false
    @Published var updateAvailable = false
    @Published var manifest: UpdateManifest? = nil
    @Published var downloadProgress: Double = 0
    @Published var isDownloading = false
    @Published var isInstalling = false
    @Published var error: String? = nil

    private let lastCheckKey = "ziporzoom.lastUpdateCheck"

    var lastCheckedDate: Date? {
        let ts = UserDefaults.standard.double(forKey: lastCheckKey)
        return ts > 0 ? Date(timeIntervalSince1970: ts) : nil
    }

    func shouldAutoCheck() -> Bool {
        guard let last = lastCheckedDate else { return true }
        return Date().timeIntervalSince(last) > 86400 // 24 hours
    }

    func checkForUpdate(serverURL: String? = nil) async {
        let url = serverURL ?? UserDefaults.standard.string(forKey: "updateServerURL") ?? "http://localhost:4040"
        isChecking = true
        error = nil

        do {
            if let found = try await UpdateService.checkForUpdate(serverURL: url) {
                manifest = found
                updateAvailable = true
            } else {
                // Already up to date — only show error if user manually checked
                error = nil
            }
            UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: lastCheckKey)
        } catch {
            self.error = error.localizedDescription
        }
        isChecking = false
    }

    func downloadAndInstall() async {
        guard let manifest else { return }
        isDownloading = true
        downloadProgress = 0
        error = nil

        do {
            let newAppURL = try await UpdateService.downloadUpdate(from: manifest) { [weak self] progress in
                Task { @MainActor [weak self] in
                    self?.downloadProgress = progress
                }
            }
            isDownloading = false
            isInstalling = true
            try UpdateService.installAndRelaunch(newAppURL: newAppURL)
        } catch {
            self.error = error.localizedDescription
            isDownloading = false
            isInstalling = false
        }
    }

    func dismiss() {
        updateAvailable = false
        manifest = nil
        error = nil
        downloadProgress = 0
    }
}
