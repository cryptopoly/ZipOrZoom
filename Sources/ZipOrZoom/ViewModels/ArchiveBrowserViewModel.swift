import SwiftUI
import UniformTypeIdentifiers

@MainActor
class ArchiveBrowserViewModel: ObservableObject {
    // MARK: - Archive state
    @Published var archiveURL: URL? = nil
    @Published var archiveMetadata: ArchiveMetadata? = nil
    @Published var allItems: [ArchiveItem] = []
    @Published var displayedItems: [ArchiveItem] = []
    @Published var selectedItems: Set<ArchiveItem.ID> = []
    @Published var navigation = NavigationState()
    @Published var isLoading: Bool = false
    @Published var errorMessage: String? = nil
    @Published var statusMessage: String = "Ready"
    @Published var password: String? = nil

    // MARK: - Search
    @Published var searchQuery: String = "" {
        didSet { updateDisplayedItems() }
    }
    @Published var isSearchFocused: Bool = false

    // MARK: - Sort
    @Published var sortOrder: [KeyPathComparator<ArchiveItem>] = [
        .init(\.name, order: .forward)
    ]

    // MARK: - Sheet/window toggles
    @Published var showPasswordPrompt: Bool = false
    @Published var showCreateSheet: Bool = false
    @Published var showExtractSheet: Bool = false
    @Published var showTestSheet: Bool = false
    @Published var showSplitSheet: Bool = false
    @Published var showSFXSheet: Bool = false
    @Published var showInfoPopover: Bool = false
    @Published var showBenchmark: Bool = false
    @Published var showPreferences: Bool = false
    @Published var showAbout: Bool = false

    // MARK: - Delete confirmation
    @Published var showDeleteConfirmation: Bool = false

    // MARK: - Repair
    @Published var showRepairSheet: Bool = false
    @Published var repairResult: String? = nil

    // MARK: - Missing format install prompt
    @Published var showInstallFormatSheet: Bool = false
    @Published var missingPluginId: String? = nil

    // MARK: - Hash / Checksum (Feature 9)
    @Published var showHashSheet: Bool = false

    // MARK: - Archive Comment (Feature 4)
    @Published var showCommentSheet: Bool = false
    @Published var currentArchiveComment: String = ""

    // MARK: - Lock confirmation (Feature 3)
    @Published var showLockConfirmation: Bool = false

    // MARK: - New differentiating features
    @Published var showDiffSheet: Bool = false
    @Published var showBatchSheet: Bool = false
    @Published var showTimelineSheet: Bool = false
    @Published var showWatchFoldersSheet: Bool = false
    @Published var showPresetsSheet: Bool = false
    @Published var showRecompressionSheet: Bool = false
    @Published var showHealthSheet: Bool = false
    @Published var showHelpGuide: Bool = false
    @Published var showShortcutSheet: Bool = false

    // MARK: - Flat view
    @Published var isFlatView: Bool = false {
        didSet { updateDisplayedItems() }
    }

    // MARK: - Recent archives
    @Published var recentArchives: [URL] = RecentArchivesManager.recentURLs

    // MARK: - Test results
    @Published var testResult: (success: Bool, output: String)? = nil

    // MARK: - Open archive

    func openArchive(url: URL) async {
        // Check if the format is recognised but its tool isn't installed
        if let format = ArchiveFormat.detect(from: url), !format.isToolInstalled {
            if let plugin = format.requiredPlugin {
                missingPluginId = plugin.id
                showInstallFormatSheet = true
                statusMessage = "\(format.displayName) support requires installing \(plugin.brewPackage)"
                return
            }
        }

        // Also check for formats we recognise via plugin registry but not yet in ArchiveFormat
        if ArchiveFormat.detect(from: url) == nil {
            if let plugin = FormatPluginManager.suggestPlugin(for: url) {
                missingPluginId = plugin.id
                showInstallFormatSheet = true
                statusMessage = "This file type requires installing \(plugin.brewPackage)"
                return
            }
        }

        archiveURL = url
        isLoading = true
        errorMessage = nil
        statusMessage = "Loading \(url.lastPathComponent)..."
        RecentArchivesManager.recordOpen(url)
        recentArchives = RecentArchivesManager.recentURLs

        do {
            allItems = try await ArchiveService.listContents(of: url, password: password)
            navigation.reset()
            updateDisplayedItems()

            let format = ArchiveFormat.detect(from: url) ?? .zip
            archiveMetadata = ArchiveMetadata.build(
                from: allItems, format: format, fileURL: url,
                isPasswordProtected: password != nil
            )
            let fileCount = allItems.filter { !$0.isDirectory }.count
            let dirCount = allItems.filter { $0.isDirectory }.count
            statusMessage = "\(fileCount) file(s), \(dirCount) folder(s)"
        } catch ArchiveError.incorrectPassword {
            statusMessage = "Incorrect password"
            password = nil
            showPasswordPrompt = true
        } catch ArchiveError.passwordRequired {
            statusMessage = "Password required"
            showPasswordPrompt = true
        } catch {
            errorMessage = error.localizedDescription
            statusMessage = "Error"
        }
        isLoading = false
    }

    func closeArchive() {
        archiveURL = nil
        allItems = []
        displayedItems = []
        selectedItems = []
        archiveMetadata = nil
        navigation.reset()
        password = nil
        searchQuery = ""
        isFlatView = false
        statusMessage = "Ready"
        errorMessage = nil
    }

    // MARK: - Navigation

    func navigateInto(item: ArchiveItem) {
        if item.isDirectory {
            let path = item.path.hasSuffix("/") ? item.path : item.path + "/"
            navigation.navigate(to: path)
            updateDisplayedItems()
        } else {
            // Double-clicking a file opens it
            viewFile(item: item)
        }
    }

    // MARK: - View file (extract to temp & open)

    func viewSelectedFile() {
        guard let id = selectedItems.first,
              let item = allItems.first(where: { $0.id == id }),
              !item.isDirectory else { return }
        viewFile(item: item)
    }

    func viewFile(item: ArchiveItem) {
        guard let url = archiveURL else { return }
        Task {
            let tempDir = FileManager.default.temporaryDirectory
                .appendingPathComponent("ZipOrZoom-\(UUID().uuidString)")
            try? FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

            let options = ExtractOptions(
                destinationURL: tempDir,
                password: password,
                selectedPaths: [item.path]
            )
            do {
                try await ArchiveService.extract(url: url, options: options)
                // Find the extracted file (may be nested in subdirectories)
                let extractedURL = tempDir.appendingPathComponent(item.path)
                if FileManager.default.fileExists(atPath: extractedURL.path) {
                    NSWorkspace.shared.open(extractedURL)
                } else {
                    // Try flat name if archive handler extracts without path
                    let flatURL = tempDir.appendingPathComponent(item.name)
                    if FileManager.default.fileExists(atPath: flatURL.path) {
                        NSWorkspace.shared.open(flatURL)
                    } else {
                        errorMessage = "Could not locate extracted file"
                    }
                }
            } catch {
                errorMessage = "Failed to view file: \(error.localizedDescription)"
            }
        }
    }

    func goBack() {
        navigation.goBack()
        updateDisplayedItems()
    }

    func goForward() {
        navigation.goForward()
        updateDisplayedItems()
    }

    func goUp() {
        navigation.goUp()
        updateDisplayedItems()
    }

    func navigateTo(path: String) {
        navigation.navigate(to: path)
        updateDisplayedItems()
    }

    // MARK: - Display filtering

    func updateDisplayedItems() {
        var filtered: [ArchiveItem]

        if isFlatView {
            // Show all files (no directories) in a flat list
            filtered = allItems.filter { !$0.isDirectory }
        } else {
            let prefix = navigation.currentPath
            filtered = allItems.filter { item in
                let itemPath = item.path
                guard itemPath.hasPrefix(prefix) else { return false }
                let relative = String(itemPath.dropFirst(prefix.count))

                // Remove trailing slash for directory check
                let cleaned = relative.hasSuffix("/") ? String(relative.dropLast()) : relative
                guard !cleaned.isEmpty else { return false }

                // Only immediate children (no nested slashes)
                return !cleaned.contains("/")
            }
        }

        // Apply search filter
        if !searchQuery.isEmpty {
            filtered = FileSearchService.search(items: filtered, query: searchQuery)
        }

        // Sort: directories first, then by sort order
        filtered.sort { a, b in
            if a.isDirectory != b.isDirectory {
                return a.isDirectory
            }
            return a.name.localizedStandardCompare(b.name) == .orderedAscending
        }

        displayedItems = filtered
    }

    // MARK: - Extract

    func extractAll(to destination: URL) async {
        guard let url = archiveURL else { return }
        isLoading = true
        statusMessage = "Extracting..."
        do {
            let options = ExtractOptions(destinationURL: destination, password: password)
            try await ArchiveService.extract(url: url, options: options)
            statusMessage = "Extraction complete"
            NSWorkspace.shared.open(destination)
        } catch {
            errorMessage = error.localizedDescription
            statusMessage = "Extraction failed"
        }
        isLoading = false
    }

    func extractSelected(to destination: URL) async {
        guard let url = archiveURL else { return }
        let paths = allItems.filter { selectedItems.contains($0.id) }.map(\.path)
        guard !paths.isEmpty else {
            await extractAll(to: destination)
            return
        }

        isLoading = true
        statusMessage = "Extracting \(paths.count) item(s)..."
        do {
            let options = ExtractOptions(
                destinationURL: destination,
                password: password,
                selectedPaths: paths
            )
            try await ArchiveService.extract(url: url, options: options)
            statusMessage = "Extraction complete"
            NSWorkspace.shared.open(destination)
        } catch {
            errorMessage = error.localizedDescription
            statusMessage = "Extraction failed"
        }
        isLoading = false
    }

    // MARK: - Test archive

    func runTestArchive() async {
        guard let url = archiveURL else { return }
        isLoading = true
        statusMessage = "Testing archive..."
        do {
            testResult = try await ArchiveService.testArchive(at: url, password: password)
            statusMessage = testResult?.success == true ? "Archive OK" : "Archive has errors"
        } catch {
            testResult = (false, error.localizedDescription)
            statusMessage = "Test failed"
        }
        isLoading = false
    }

    // MARK: - Delete from archive (ZIP only)

    var canDeleteFromArchive: Bool {
        guard let url = archiveURL,
              ArchiveFormat.detect(from: url) == .zip,
              !selectedItems.isEmpty else { return false }
        return true
    }

    func deleteSelectedFromArchive() async {
        guard let url = archiveURL else { return }
        let paths = allItems.filter { selectedItems.contains($0.id) }.map(\.path)
        guard !paths.isEmpty else { return }

        // Preserve current navigation path so we don't reset to root
        let savedPath = navigation.currentPath

        isLoading = true
        statusMessage = "Deleting \(paths.count) item(s)..."
        do {
            try await ZipHandler.deleteEntries(from: url, paths: paths)
            selectedItems.removeAll()
            statusMessage = "Deleted \(paths.count) item(s)"
            // Refresh the archive listing
            await openArchive(url: url)
            // Restore navigation to where the user was
            navigation.navigate(to: savedPath)
            updateDisplayedItems()
        } catch {
            errorMessage = error.localizedDescription
            statusMessage = "Delete failed"
        }
        isLoading = false
    }

    // MARK: - Repair archive (ZIP only)

    var canRepairArchive: Bool {
        guard let url = archiveURL,
              ArchiveFormat.detect(from: url) == .zip else { return false }
        return true
    }

    func repairArchive() async {
        guard let url = archiveURL else { return }
        isLoading = true
        statusMessage = "Repairing archive..."
        repairResult = nil

        let repairedName = url.deletingPathExtension().lastPathComponent + "_repaired.zip"
        let outputURL = url.deletingLastPathComponent().appendingPathComponent(repairedName)

        do {
            let result = try await ZipHandler.repair(archiveURL: url, outputURL: outputURL)
            repairResult = result
            statusMessage = "Repair complete"
            showRepairSheet = true
        } catch {
            repairResult = "Repair failed: \(error.localizedDescription)"
            statusMessage = "Repair failed"
            showRepairSheet = true
        }
        isLoading = false
    }

    // MARK: - Lock archive (Feature 3)

    var canLockArchive: Bool {
        guard let url = archiveURL else { return false }
        return ArchiveFormat.detect(from: url) == .rar && RarHandler.isRarCreationAvailable
    }

    func lockCurrentArchive() async {
        guard let url = archiveURL else { return }
        isLoading = true
        statusMessage = "Locking archive..."
        do {
            try await RarHandler.lockArchive(at: url)
            statusMessage = "Archive locked"
        } catch {
            errorMessage = error.localizedDescription
            statusMessage = "Lock failed"
        }
        isLoading = false
    }

    // MARK: - Archive comment (Feature 4)

    var canShowComment: Bool {
        guard let url = archiveURL else { return false }
        let fmt = ArchiveFormat.detect(from: url)
        return fmt == .zip || fmt == .rar
    }

    func loadArchiveComment() async {
        guard let url = archiveURL else { return }
        let fmt = ArchiveFormat.detect(from: url)
        if fmt == .zip {
            currentArchiveComment = await ZipHandler.readComment(from: url) ?? ""
        } else if fmt == .rar {
            currentArchiveComment = await RarHandler.readComment(from: url) ?? ""
        }
        showCommentSheet = true
    }

    // MARK: - Drop handling

    func handleDrop(urls: [URL]) {
        guard let first = urls.first else { return }
        if ArchiveFormat.detect(from: first) != nil {
            Task { await openArchive(url: first) }
        }
    }

    // MARK: - Computed

    var selectedPaths: [String] {
        allItems.filter { selectedItems.contains($0.id) }.map(\.path)
    }

    var windowTitle: String {
        if let url = archiveURL {
            return "ZipOrZoom - \(url.lastPathComponent)"
        }
        return "ZipOrZoom"
    }

    // MARK: - Reveal in Finder

    func revealInFinder() {
        guard let url = archiveURL else { return }
        NSWorkspace.shared.activateFileViewerSelecting([url])
    }

    // MARK: - Open in Terminal

    func openInTerminal() {
        guard let url = archiveURL else { return }
        let folder = url.deletingLastPathComponent()
        // Use open(1) to launch Terminal.app safely without AppleScript injection risk
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/open")
        process.arguments = ["-a", "Terminal", folder.path]
        try? process.run()
    }

    // MARK: - Selected size total

    var selectedSizeTotal: Int64 {
        allItems
            .filter { selectedItems.contains($0.id) && !$0.isDirectory }
            .reduce(0) { $0 + $1.size }
    }

    var selectedCompressedTotal: Int64 {
        allItems
            .filter { selectedItems.contains($0.id) && !$0.isDirectory }
            .reduce(0) { $0 + $1.compressedSize }
    }

    // MARK: - Quick Look

    func quickLookSelectedFile() {
        guard let id = selectedItems.first,
              let item = allItems.first(where: { $0.id == id }),
              !item.isDirectory else { return }
        viewFile(item: item)
    }
}
