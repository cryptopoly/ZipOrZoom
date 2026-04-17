import Cocoa
import FinderSync

class FinderSync: FIFinderSync {

    // Archive file extensions we recognise
    private static let archiveExtensions: Set<String> = [
        "zip", "tar", "gz", "tgz", "bz2", "tbz2", "xz", "txz",
        "rar", "7z", "zst", "tzst", "br", "lz4"
    ]

    override init() {
        super.init()
        // Monitor the user's home directory (Finder Sync requires at least one observed folder)
        let home = URL(fileURLWithPath: NSHomeDirectory())
        FIFinderSyncController.default().directoryURLs = [home]
    }

    // MARK: - Context Menu

    override func menu(for menuKind: FIMenuKind) -> NSMenu? {
        let menu = NSMenu(title: "ZipOrZoom")

        let items = FIFinderSyncController.default().selectedItemURLs() ?? []
        let hasArchives = items.contains { Self.isArchive($0) }

        // Always show Compress
        let compressItem = NSMenuItem(
            title: "Compress with ZipOrZoom",
            action: #selector(compressAction(_:)),
            keyEquivalent: ""
        )
        compressItem.image = NSImage(systemSymbolName: "archivebox", accessibilityDescription: nil)
        menu.addItem(compressItem)

        // Show Extract and Test only for archive files
        if hasArchives {
            let extractItem = NSMenuItem(
                title: "Extract with ZipOrZoom",
                action: #selector(extractAction(_:)),
                keyEquivalent: ""
            )
            extractItem.image = NSImage(systemSymbolName: "arrow.down.to.line", accessibilityDescription: nil)
            menu.addItem(extractItem)

            let testItem = NSMenuItem(
                title: "Test Integrity",
                action: #selector(testAction(_:)),
                keyEquivalent: ""
            )
            testItem.image = NSImage(systemSymbolName: "checkmark.shield", accessibilityDescription: nil)
            menu.addItem(testItem)
        }

        return menu
    }

    // MARK: - Actions

    @objc func compressAction(_ sender: AnyObject?) {
        guard let items = FIFinderSyncController.default().selectedItemURLs(),
              let first = items.first else { return }
        openZipOrZoom(action: "compress", path: first.path)
    }

    @objc func extractAction(_ sender: AnyObject?) {
        guard let items = FIFinderSyncController.default().selectedItemURLs(),
              let first = items.first else { return }
        openZipOrZoom(action: "extract", path: first.path)
    }

    @objc func testAction(_ sender: AnyObject?) {
        guard let items = FIFinderSyncController.default().selectedItemURLs(),
              let first = items.first else { return }
        openZipOrZoom(action: "test", path: first.path)
    }

    // MARK: - Helpers

    private func openZipOrZoom(action: String, path: String) {
        // Use URL scheme to communicate with the main app
        var components = URLComponents()
        components.scheme = "ziporzoom"
        components.host = action
        components.queryItems = [URLQueryItem(name: "path", value: path)]

        if let url = components.url {
            NSWorkspace.shared.open(url)
        }
    }

    private static func isArchive(_ url: URL) -> Bool {
        let ext = url.pathExtension.lowercased()
        if archiveExtensions.contains(ext) { return true }
        // Check compound extensions like .tar.gz
        let name = url.lastPathComponent.lowercased()
        let compounds = ["tar.gz", "tar.bz2", "tar.xz", "tar.zst", "tar.br", "tar.lz4"]
        return compounds.contains(where: { name.hasSuffix(".\($0)") })
    }
}
