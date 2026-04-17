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
                text: "Open an archive, create a new one, or use the smart dashboard drop zone to compress files and folders or extract archives immediately."
            )
            highlightCard(
                label: "GOOD TO KNOW",
                labelColor: .orange,
                text: "Most features also live in the menu bar. Use Home to return to the dashboard, Commands for archive actions, Tools for power features, and Preferences for extraction, visibility, updates, and format tools."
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
        GuideSection(icon: "house", title: "Dashboard & Getting Started", items: [
            GuideItem("Open archive", "Open a ZIP, TAR, GZ, BZ2, XZ, ZSTD, Brotli, LZ4, RAR, 7Z, or other supported archive from the file picker.", shortcut: "\u{2318}O"),
            GuideItem("Create new archive", "Open the Create Archive sheet to build a new archive from files or folders.", shortcut: "\u{2318}N"),
            GuideItem("Smart drop zone", "Drop regular files or folders onto the dashboard to compress them immediately. Drop existing archives onto the dashboard to extract them immediately.", shortcut: nil),
            GuideItem("Home button", "Use the toolbar Home button to close the current archive and return to the dashboard.", shortcut: nil),
            GuideItem("Recent archives", "Reopen one of your recently opened archives from the dashboard or the File menu.", shortcut: nil),
            GuideItem("Close archive", "Close the current archive and return to the dashboard view.", shortcut: "\u{2318}W"),
        ]),

        GuideSection(icon: "plus.square.on.square", title: "Creating & Updating Archives", items: [
            GuideItem("Format and level", "Choose the output format and compression level for new archives. Formats appear dynamically when their required tools are available.", shortcut: nil),
            GuideItem("Passwords and encryption", "Create encrypted ZIP, RAR, and 7Z archives with password confirmation.", shortcut: nil),
            GuideItem("Split volumes", "Split a large archive into multiple size-based parts using KB, MB, or GB units.", shortcut: nil),
            GuideItem("Self-extracting archives", "Create ZIP-based self-extracting shell archives for macOS and Linux.", shortcut: nil),
            GuideItem("Update modes", "Add, Update, Freshen, or Synchronize an existing archive instead of always creating from scratch.", shortcut: nil),
            GuideItem("Solid archives", "Enable solid archive mode for RAR and 7Z to improve compression on related files.", shortcut: nil),
            GuideItem("Recovery record", "Add a recovery record to RAR archives to improve resilience against corruption.", shortcut: nil),
            GuideItem("Lock archive", "Lock a RAR archive after creation to make it permanently read-only.", shortcut: nil),
            GuideItem("Archive comment", "Write an archive comment for ZIP and RAR archives at creation time.", shortcut: nil),
            GuideItem("7-Zip tuning", "Adjust 7Z compression method, dictionary size, word size, and thread count when you need finer control.", shortcut: nil),
            GuideItem("Estimate size", "Estimate compressed size before creating an archive.", shortcut: nil),
            GuideItem("Duplicate detection", "Detect duplicate source files before you create the archive so you can avoid packing the same data twice.", shortcut: nil),
            GuideItem("Presets", "Open Smart Presets from the Create Archive sheet to quickly reuse saved settings.", shortcut: nil),
        ]),

        GuideSection(icon: "arrow.down.to.line", title: "Extracting, Viewing & Opening Files", items: [
            GuideItem("Extract all or selected", "Extract the entire archive or only the items you selected in the file list.", shortcut: "\u{2318}E"),
            GuideItem("Overwrite and permissions", "Extraction respects overwrite settings and permission preservation choices.", shortcut: nil),
            GuideItem("Open after extraction", "Open the destination folder automatically when extraction finishes if that preference is enabled.", shortcut: nil),
            GuideItem("Delete after extraction", "Optionally delete the original archive after a successful extraction from Preferences.", shortcut: nil),
            GuideItem("View file", "Extract a selected file to a temporary location and open it in its default app.", shortcut: nil),
            GuideItem("Quick Look", "Press Space to preview the selected file without extracting the whole archive manually.", shortcut: "Space"),
            GuideItem("Drag out to Finder", "Drag files from the archive list into Finder to extract them directly on drop.", shortcut: nil),
            GuideItem("Password prompt", "If an archive is encrypted, ZipOrZoom prompts for the password when you open or extract it.", shortcut: nil),
        ]),

        GuideSection(icon: "magnifyingglass", title: "Browsing & Navigation", items: [
            GuideItem("File list", "Browse archive contents in a sortable list with file metadata including size, compressed size, dates, methods, and CRC when available.", shortcut: nil),
            GuideItem("Search", "Filter the visible archive contents in real time by file name.", shortcut: "\u{2318}F"),
            GuideItem("Flat view", "Switch between folder hierarchy and a flat file-only view for large nested archives.", shortcut: "\u{21E7}\u{2318}L"),
            GuideItem("Breadcrumbs", "Navigate inside the archive by clicking any breadcrumb segment.", shortcut: nil),
            GuideItem("Back, Forward, and Up", "Use the navigation buttons above the file list to move around the archive.", shortcut: nil),
            GuideItem("Archive info popover", "Inspect format, counts, sizes, ratio, and encryption status from the Info button.", shortcut: "\u{21E7}\u{2318}I"),
            GuideItem("Status bar totals", "The status bar shows totals and selection sizes so you can gauge what you are working with.", shortcut: nil),
        ]),

        GuideSection(icon: "hammer", title: "Testing, Comparison & Repair", items: [
            GuideItem("Test integrity", "Verify whether the current archive is healthy and inspect the test output.", shortcut: "\u{21E7}\u{2318}T"),
            GuideItem("Repair ZIP archives", "Attempt to repair a damaged ZIP archive and create a repaired copy with a new filename.", shortcut: nil),
            GuideItem("Hash and checksum", "Generate hashes for files using MD5, SHA1, SHA256, SHA512, and other supported digest actions.", shortcut: "\u{21E7}\u{2318}H"),
            GuideItem("Compare archives", "Diff two archives to see added, removed, and changed files.", shortcut: "\u{2325}\u{2318}D"),
            GuideItem("Archive timeline", "Inspect archive history and compare versions with the same name pattern.", shortcut: nil),
            GuideItem("Benchmark", "Benchmark supported archive formats on your own hardware.", shortcut: nil),
        ]),

        GuideSection(icon: "square.and.arrow.up", title: "Archive Maintenance & Utilities", items: [
            GuideItem("Add files to an archive", "Add more files to the current archive through the Commands menu and Create Archive sheet.", shortcut: "\u{21E7}\u{2318}A"),
            GuideItem("Delete from ZIP", "Delete selected files or folders from ZIP archives with confirmation.", shortcut: "\u{232B}"),
            GuideItem("Split existing archives", "Split an archive into part files after it has already been created.", shortcut: nil),
            GuideItem("Recompress and convert", "Convert an archive to another format with the Rezip / Convert Archive Format tools.", shortcut: "\u{21E7}\u{2318}K"),
            GuideItem("Archive comment", "Read or edit comments stored inside ZIP and RAR archives.", shortcut: nil),
            GuideItem("Lock current archive", "Lock a RAR archive after creation so it cannot be modified again.", shortcut: nil),
            GuideItem("Reveal in Finder", "Show the current archive in Finder.", shortcut: "\u{21E7}\u{2318}R"),
            GuideItem("Open in Terminal", "Open Terminal.app in the current archive folder.", shortcut: nil),
        ]),

        GuideSection(icon: "gearshape.2", title: "Automation, Presets & Monitoring", items: [
            GuideItem("Batch operations", "Run bulk extract and other multi-archive workflows from one place.", shortcut: "\u{21E7}\u{2318}B"),
            GuideItem("Watch folders", "Monitor folders and create archives automatically when their contents change.", shortcut: nil),
            GuideItem("Smart presets", "Save and reuse compression presets for repeatable archive jobs.", shortcut: "\u{21E7}\u{2318}P"),
            GuideItem("Health dashboard", "Track archive health and run integrity checks from a dedicated dashboard.", shortcut: nil),
        ]),

        GuideSection(icon: "puzzlepiece.extension", title: "Formats, Plugins & Integrations", items: [
            GuideItem("Built-in formats", "ZIP, TAR, TAR.GZ, TAR.BZ2, and TAR.XZ work out of the box with system tools.", shortcut: nil),
            GuideItem("Tool-backed formats", "Install support for RAR, 7Z, ZSTD, Brotli, and LZ4 from Preferences > Tools when their CLIs are not already present.", shortcut: nil),
            GuideItem("Finder extension", "Use the Finder context menu to compress, extract, or test supported archives without opening the main window first.", shortcut: nil),
            GuideItem("Quick Look extension", "Preview archive contents directly in Finder with the bundled Quick Look extension.", shortcut: nil),
            GuideItem("Siri Shortcuts", "Use the Shortcuts app or Siri to compress files, extract archives, list contents, get archive info, or test integrity.", shortcut: nil),
            GuideItem("Preferences", "Configure default format, compression level, hidden-file visibility, extraction behaviour, update settings, and format tools.", shortcut: "\u{2318},"),
        ]),

        GuideSection(icon: "keyboard", title: "Help, Updates & Reference", items: [
            GuideItem("Keyboard shortcuts", "Open the keyboard shortcut reference at any time.", shortcut: "\u{2318}/"),
            GuideItem("Help guide", "Open this full in-app guide from the Help menu whenever you need a refresher.", shortcut: "\u{2318}?"),
            GuideItem("About panel", "Review app identity and version information from the About panel.", shortcut: nil),
            GuideItem("Update checks", "Check for app updates from the Help menu.", shortcut: nil),
        ]),
    ]
}
