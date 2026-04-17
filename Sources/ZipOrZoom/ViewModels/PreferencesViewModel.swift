import SwiftUI

class PreferencesViewModel: ObservableObject {
    @AppStorage("defaultFormat") var defaultFormat: String = "zip"
    @AppStorage("defaultCompressionLevel") var defaultCompressionLevel: Int = 6
    @AppStorage("showHiddenFiles") var showHiddenFiles: Bool = false
    @AppStorage("openAfterExtraction") var openAfterExtraction: Bool = true
    @AppStorage("confirmBeforeOverwrite") var confirmBeforeOverwrite: Bool = true
    @AppStorage("deleteArchiveAfterExtraction") var deleteArchiveAfterExtraction: Bool = false
    @AppStorage("preservePermissions") var preservePermissions: Bool = true

    // MARK: - Updates
    @AppStorage("updateServerURL") var updateServerURL: String = "http://localhost:4040"
    @AppStorage("autoCheckForUpdates") var autoCheckForUpdates: Bool = true
}
