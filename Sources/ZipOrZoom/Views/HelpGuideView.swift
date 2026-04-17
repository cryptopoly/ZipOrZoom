import SwiftUI

struct HelpGuideView: View {
    @Environment(\.dismiss) var dismiss
    @State private var searchText = ""

    private var filteredSections: [GuideSection] {
        if searchText.isEmpty { return Self.allSections }
        let query = searchText.lowercased()
        return Self.allSections.compactMap { section in
            let matchingItems = section.items.filter {
                $0.title.lowercased().contains(query) ||
                $0.description.lowercased().contains(query) ||
                ($0.shortcut?.lowercased().contains(query) ?? false)
            }
            if section.title.lowercased().contains(query) {
                return section
            }
            if matchingItems.isEmpty { return nil }
            return GuideSection(icon: section.icon, title: section.title, items: matchingItems)
        }
    }

    private var totalItems: Int {
        Self.allSections.flatMap(\.items).count
    }

    var body: some View {
        VStack(spacing: 0) {
            // Header
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("How to use ZipOrZoom")
                        .font(.title2)
                        .fontWeight(.bold)
                    Text("Archive manager for macOS — compress, extract, analyze, and automate")
                        .font(.callout)
                        .foregroundColor(.secondary)
                }
                Spacer()
                Button { dismiss() } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundColor(.secondary)
                }
                .buttonStyle(.plain)
                .keyboardShortcut(.escape, modifiers: [])
            }
            .padding(.horizontal, 24)
            .padding(.top, 20)
            .padding(.bottom, 12)

            // Search
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .foregroundColor(.secondary)
                TextField("Search features, shortcuts, tools...", text: $searchText)
                    .textFieldStyle(.plain)
                if !searchText.isEmpty {
                    Button { searchText = "" } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundColor(.secondary)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(10)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(Color(nsColor: .controlBackgroundColor))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
            )
            .padding(.horizontal, 24)
            .padding(.bottom, 8)

            Text("\(totalItems) features across \(Self.allSections.count) categories")
                .font(.caption)
                .foregroundColor(.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 24)
                .padding(.bottom, 12)

            Divider()

            // Content
            ScrollView {
                VStack(spacing: 20) {
                    if searchText.isEmpty {
                        highlightCards
                    }

                    ForEach(filteredSections) { section in
                        guideSectionView(section)
                    }

                    if filteredSections.isEmpty {
                        VStack(spacing: 8) {
                            Image(systemName: "magnifyingglass")
                                .font(.system(size: 32))
                                .foregroundColor(.secondary.opacity(0.5))
                            Text("No results for \"\(searchText)\"")
                                .foregroundColor(.secondary)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 40)
                    }
                }
                .padding(24)
            }
        }
        .frame(width: 640, height: 580)
        .background(Color(nsColor: .windowBackgroundColor))
    }

    // MARK: - Highlight Cards

    private var highlightCards: some View {
        HStack(spacing: 12) {
            highlightCard(
                label: "START HERE",
                labelColor: .green,
                text: "Open or drag an archive onto the window, or press \u{2318}N to create one. Use the toolbar for quick access to all actions."
            )
            highlightCard(
                label: "GOOD TO KNOW",
                labelColor: .orange,
                text: "Most features work from the menu bar too. Use Tools for power features and Commands for archive operations."
            )
        }
    }

    private func highlightCard(label: String, labelColor: Color, text: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label)
                .font(.caption)
                .fontWeight(.bold)
                .tracking(1.5)
                .foregroundColor(labelColor)
            Text(text)
                .font(.callout)
                .foregroundColor(.primary.opacity(0.85))
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
        )
    }

    // MARK: - Section View

    private func guideSectionView(_ section: GuideSection) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Image(systemName: section.icon)
                    .foregroundColor(.accentColor)
                Text(section.title)
                    .font(.headline)
                    .foregroundColor(.accentColor)
            }
            .padding(.bottom, 2)

            ForEach(section.items) { item in
                HStack(alignment: .top, spacing: 16) {
                    Text(item.title)
                        .fontWeight(.medium)
                        .frame(width: 170, alignment: .leading)

                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.description)
                            .foregroundColor(.secondary)
                            .fixedSize(horizontal: false, vertical: true)
                        if let shortcut = item.shortcut {
                            Text(shortcut)
                                .font(.caption)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(
                                    RoundedRectangle(cornerRadius: 4)
                                        .fill(Color(nsColor: .controlBackgroundColor))
                                )
                                .foregroundColor(.secondary)
                        }
                    }
                }
                .font(.callout)
            }
        }
    }
}

// MARK: - Data Model

private struct GuideSection: Identifiable {
    let id = UUID()
    let icon: String
    let title: String
    let items: [GuideItem]
}

private struct GuideItem: Identifiable {
    let id = UUID()
    let title: String
    let description: String
    let shortcut: String?

    init(_ title: String, _ description: String, shortcut: String? = nil) {
        self.title = title
        self.description = description
        self.shortcut = shortcut
    }
}

// MARK: - Guide Content

extension HelpGuideView {
    fileprivate static let allSections: [GuideSection] = [
        GuideSection(icon: "archivebox", title: "Opening & Creating", items: [
            GuideItem("Open archive", "Open a ZIP, TAR, GZ, BZ2, XZ, RAR, 7Z, or other supported archive from the file picker.", shortcut: "\u{2318}O"),
            GuideItem("Create archive", "Create a new archive with format selection, compression level, deduplication detection, and size estimation.", shortcut: "\u{2318}N"),
            GuideItem("Drag & drop", "Drop any archive file onto the main window to open it instantly.", shortcut: nil),
            GuideItem("Close archive", "Close the currently open archive and return to the empty state.", shortcut: "\u{2318}W"),
            GuideItem("Recent archives", "Quickly reopen one of your last 10 archives from File > Recent Archives.", shortcut: nil),
        ]),

        GuideSection(icon: "arrow.down.to.line", title: "Extracting & Viewing", items: [
            GuideItem("Extract files", "Extract all or selected files to a folder. Supports overwrite control, permission preservation, and auto-open.", shortcut: "\u{2318}E"),
            GuideItem("Quick Look", "Press Space to preview the selected file without fully extracting it.", shortcut: "Space"),
            GuideItem("Drag out to Finder", "Drag files from the archive list to extract them directly to a Finder location.", shortcut: nil),
            GuideItem("View file", "Preview an individual file by extracting it to a temp folder and opening in the default app.", shortcut: nil),
            GuideItem("Password-protected", "Automatically prompted for a password when opening encrypted ZIP or RAR archives.", shortcut: nil),
        ]),

        GuideSection(icon: "magnifyingglass", title: "Browsing & Navigation", items: [
            GuideItem("File list", "Browse archive contents in a sortable table with name, size, compressed size, ratio, date, method, and CRC columns.", shortcut: nil),
            GuideItem("Flat view", "Toggle between folder hierarchy and a flat list of all files. Useful for searching large nested archives.", shortcut: "\u{21E7}\u{2318}L"),
            GuideItem("Find files", "Search for files within the archive by name. Real-time filtering as you type.", shortcut: "\u{2318}F"),
            GuideItem("Breadcrumb bar", "Navigate folders inside the archive. Click any path segment to jump, or use Back/Forward/Up buttons.", shortcut: nil),
            GuideItem("Archive info", "See format, file/folder counts, sizes, compression ratio, and encryption status in a popover.", shortcut: "\u{21E7}\u{2318}I"),
            GuideItem("Selection size total", "The status bar shows combined uncompressed and compressed size of selected files.", shortcut: nil),
        ]),

        GuideSection(icon: "hammer", title: "Archive Tools", items: [
            GuideItem("Test integrity", "Verify an archive isn't corrupted. Shows success/failure with detailed output.", shortcut: "\u{21E7}\u{2318}T"),
            GuideItem("Repair archive", "Attempt to fix a corrupted ZIP archive. Creates a repaired copy with \"_repaired.zip\" suffix.", shortcut: nil),
            GuideItem("Hash / checksum", "Calculate MD5, SHA1, SHA256, or SHA512 hashes for files. Copy results to clipboard.", shortcut: "\u{21E7}\u{2318}H"),
            GuideItem("Compare archives", "Diff two archives side-by-side to see added, removed, and changed files with colour-coded badges.", shortcut: "\u{2325}\u{2318}D"),
            GuideItem("Archive timeline", "View version history for archives with the same name pattern. Compare adjacent versions.", shortcut: nil),
            GuideItem("Benchmark", "Test compression speed and ratio across ZIP, TAR.GZ, TAR.BZ2, and TAR.XZ on your hardware.", shortcut: nil),
        ]),

        GuideSection(icon: "square.and.arrow.up", title: "Advanced Operations", items: [
            GuideItem("Add files", "Add additional files to an existing ZIP archive.", shortcut: "\u{21E7}\u{2318}A"),
            GuideItem("Delete files", "Remove files or folders from a ZIP archive. Supports batch deletion with confirmation.", shortcut: "\u{232B}"),
            GuideItem("Split archive", "Divide a large archive into smaller volumes with configurable size (KB, MB, GB).", shortcut: nil),
            GuideItem("Convert format", "Convert an archive to a different format via Commands > Convert Archive Format or the Rezip toolbar button.", shortcut: "\u{21E7}\u{2318}K"),
            GuideItem("Create SFX", "Generate a self-extracting shell script archive that works on macOS and Linux.", shortcut: nil),
            GuideItem("Archive comment", "View or edit the embedded comment in ZIP and RAR archives.", shortcut: nil),
            GuideItem("Lock archive", "Make a RAR archive permanently read-only. This cannot be undone.", shortcut: nil),
            GuideItem("Reveal in Finder", "Show the archive file in Finder.", shortcut: "\u{21E7}\u{2318}R"),
            GuideItem("Open in Terminal", "Open Terminal.app in the archive's parent folder for command-line work.", shortcut: nil),
        ]),

        GuideSection(icon: "gearshape.2", title: "Automation", items: [
            GuideItem("Batch operations", "Process multiple archives at once — extract or compress a queue of files with status tracking.", shortcut: "\u{21E7}\u{2318}B"),
            GuideItem("Watch folders", "Automatically create timestamped archives when a watched folder's contents change.", shortcut: nil),
            GuideItem("Smart presets", "Save and apply compression presets (format, level, solid archive, recovery record).", shortcut: "\u{21E7}\u{2318}P"),
            GuideItem("Health dashboard", "Monitor archives with scheduled integrity checks and system notifications on failure.", shortcut: nil),
        ]),

        GuideSection(icon: "mic", title: "Siri Shortcuts", items: [
            GuideItem("Compress files", "\"Compress files with ZipOrZoom\" — create archives from Siri, Shortcuts app, or Automator.", shortcut: nil),
            GuideItem("Extract archive", "\"Extract archive with ZipOrZoom\" — extract with optional password via voice or automation.", shortcut: nil),
            GuideItem("List contents", "\"List archive contents with ZipOrZoom\" — get file names and sizes without opening the app.", shortcut: nil),
            GuideItem("Get archive info", "\"Get archive info with ZipOrZoom\" — format, counts, sizes, and compression ratio.", shortcut: nil),
            GuideItem("Test archive", "\"Check archive integrity with ZipOrZoom\" — verify archives hands-free.", shortcut: nil),
            GuideItem("Batch compress", "\"Batch compress with ZipOrZoom\" — compress multiple files via Shortcuts.", shortcut: nil),
        ]),

        GuideSection(icon: "puzzlepiece.extension", title: "Formats & Plugins", items: [
            GuideItem("Built-in formats", "ZIP, TAR, TAR.GZ, TAR.BZ2, and TAR.XZ work out of the box with macOS system tools.", shortcut: nil),
            GuideItem("Plugin formats", "RAR and 7Z support can be installed via Homebrew from Preferences > Tools.", shortcut: nil),
            GuideItem("Preferences", "Set default format, compression level, extraction behaviour, and manage plugins.", shortcut: "\u{2318},"),
        ]),

        GuideSection(icon: "keyboard", title: "Quick Reference", items: [
            GuideItem("Keyboard shortcuts", "Press \u{2318}/ to see all keyboard shortcuts in a floating overlay.", shortcut: "\u{2318}/"),
            GuideItem("Help guide", "This guide! Access it anytime from Help > ZipOrZoom Help.", shortcut: "\u{2318}?"),
        ]),
    ]
}
