import Cocoa
import FinderSync

/// Finder context menu for ZipOrZoom. It does no archive work: each item
/// hands the whole selection to the containing ZipOrZoom app through a
/// `ziporzoom://` URL, and the app asks the user to confirm.
/// Compiled together with Sources/ArchiveListing by build-mac-extensions.sh.
@objc(FinderSync)
final class FinderSync: FIFinderSync {

    override init() {
        super.init()
        // Menus only appear for items inside observed folders; observe everything.
        FIFinderSyncController.default().directoryURLs = [URL(fileURLWithPath: "/")]
    }

    override func menu(for menuKind: FIMenuKind) -> NSMenu? {
        guard menuKind == .contextualMenuForItems else { return nil }
        let selection = selectedPaths()
        guard !selection.isEmpty else { return nil }

        let menu = NSMenu(title: "ZipOrZoom")
        menu.addItem(item("Compress with ZipOrZoom", #selector(compress(_:)), symbol: "archivebox"))
        if selection.contains(where: { ArchiveNames.isArchive(($0 as NSString).lastPathComponent) }) {
            menu.addItem(item("Extract Here with ZipOrZoom", #selector(extract(_:)), symbol: "arrow.down.doc"))
            menu.addItem(item("Open in ZipOrZoom", #selector(open(_:)), symbol: "doc.zipper"))
        }
        return menu
    }

    @objc func compress(_ sender: AnyObject?) {
        handOff(.compress, paths: selectedPaths())
    }

    @objc func extract(_ sender: AnyObject?) {
        handOff(.extract, paths: selectedPaths().filter { ArchiveNames.isArchive(($0 as NSString).lastPathComponent) })
    }

    @objc func open(_ sender: AnyObject?) {
        handOff(.open, paths: selectedPaths().filter { ArchiveNames.isArchive(($0 as NSString).lastPathComponent) })
    }

    private func item(_ title: String, _ action: Selector, symbol: String) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
        item.image = NSImage(systemSymbolName: symbol, accessibilityDescription: nil)
        return item
    }

    private func selectedPaths() -> [String] {
        (FIFinderSyncController.default().selectedItemURLs() ?? []).filter(\.isFileURL).map(\.path)
    }

    private func handOff(_ action: HandOffURL.Action, paths: [String]) {
        guard let url = HandOffURL.make(action, paths: paths) else { return }
        // Contents/PlugIns/X.appex -> the ZipOrZoom.app that contains it, so the
        // URL reaches this copy of the app rather than any other handler.
        let app = Bundle.main.bundleURL
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        if app.pathExtension == "app" {
            NSWorkspace.shared.open([url], withApplicationAt: app, configuration: NSWorkspace.OpenConfiguration()) { _, error in
                if error != nil { NSWorkspace.shared.open(url) }
            }
        } else {
            NSWorkspace.shared.open(url)
        }
    }
}
