import AppIntents

@available(macOS 13.0, *)
struct ZipOrZoomShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: CompressFilesIntent(),
            phrases: [
                "Compress files with \(.applicationName)",
                "Create archive with \(.applicationName)",
                "Zip files with \(.applicationName)"
            ],
            shortTitle: "Compress Files",
            systemImageName: "archivebox"
        )
        AppShortcut(
            intent: ExtractArchiveIntent(),
            phrases: [
                "Extract archive with \(.applicationName)",
                "Unzip with \(.applicationName)",
                "Decompress with \(.applicationName)"
            ],
            shortTitle: "Extract Archive",
            systemImageName: "arrow.down.to.line"
        )
        AppShortcut(
            intent: ListArchiveContentsIntent(),
            phrases: [
                "List archive contents with \(.applicationName)",
                "Show what's in archive with \(.applicationName)"
            ],
            shortTitle: "List Contents",
            systemImageName: "list.bullet"
        )
        AppShortcut(
            intent: GetArchiveInfoIntent(),
            phrases: [
                "Get archive info with \(.applicationName)",
                "Archive details with \(.applicationName)"
            ],
            shortTitle: "Archive Info",
            systemImageName: "info.circle"
        )
        AppShortcut(
            intent: BatchCompressIntent(),
            phrases: [
                "Batch compress with \(.applicationName)",
                "Compress multiple files with \(.applicationName)"
            ],
            shortTitle: "Batch Compress",
            systemImageName: "square.stack"
        )
        AppShortcut(
            intent: TestArchiveIntent(),
            phrases: [
                "Test archive with \(.applicationName)",
                "Check archive integrity with \(.applicationName)",
                "Verify archive with \(.applicationName)"
            ],
            shortTitle: "Test Archive",
            systemImageName: "checkmark.shield"
        )
    }
}
