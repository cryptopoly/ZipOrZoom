import SwiftUI

struct KeyboardShortcutsView: View {
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Keyboard Shortcuts")
                    .font(.title2)
                    .fontWeight(.bold)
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
            .padding(.bottom, 16)

            Divider()

            ScrollView {
                VStack(spacing: 20) {
                    ForEach(Self.sections) { section in
                        shortcutSection(section)
                    }
                }
                .padding(24)
            }
        }
        .frame(width: 480, height: 520)
        .background(Color(nsColor: .windowBackgroundColor))
    }

    private func shortcutSection(_ section: ShortcutSection) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(section.title)
                .font(.headline)
                .foregroundColor(.accentColor)
                .padding(.bottom, 2)

            ForEach(section.shortcuts) { shortcut in
                HStack {
                    Text(shortcut.label)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text(shortcut.keys)
                        .font(.system(.callout, design: .monospaced))
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(
                            RoundedRectangle(cornerRadius: 5)
                                .fill(Color(nsColor: .controlBackgroundColor))
                        )
                        .overlay(
                            RoundedRectangle(cornerRadius: 5)
                                .stroke(Color(nsColor: .separatorColor), lineWidth: 1)
                        )
                }
                .font(.callout)
            }
        }
    }

    // MARK: - Data

    private struct ShortcutSection: Identifiable {
        let id = UUID()
        let title: String
        let shortcuts: [ShortcutEntry]
    }

    private struct ShortcutEntry: Identifiable {
        let id = UUID()
        let label: String
        let keys: String
    }

    private static let sections: [ShortcutSection] = [
        ShortcutSection(title: "File", shortcuts: [
            ShortcutEntry(label: "New Archive", keys: "\u{2318}N"),
            ShortcutEntry(label: "Open Archive", keys: "\u{2318}O"),
            ShortcutEntry(label: "Close Archive", keys: "\u{2318}W"),
            ShortcutEntry(label: "Reveal in Finder", keys: "\u{21E7}\u{2318}R"),
            ShortcutEntry(label: "Preferences", keys: "\u{2318},"),
        ]),
        ShortcutSection(title: "Commands", shortcuts: [
            ShortcutEntry(label: "Add Files to Archive", keys: "\u{21E7}\u{2318}A"),
            ShortcutEntry(label: "Extract", keys: "\u{2318}E"),
            ShortcutEntry(label: "Test Archive", keys: "\u{21E7}\u{2318}T"),
            ShortcutEntry(label: "Delete Files", keys: "\u{232B}"),
            ShortcutEntry(label: "Find Files", keys: "\u{2318}F"),
            ShortcutEntry(label: "Archive Information", keys: "\u{21E7}\u{2318}I"),
            ShortcutEntry(label: "Flat View", keys: "\u{21E7}\u{2318}L"),
        ]),
        ShortcutSection(title: "Tools", shortcuts: [
            ShortcutEntry(label: "Hash / Checksum", keys: "\u{21E7}\u{2318}H"),
            ShortcutEntry(label: "Compare Archives", keys: "\u{2325}\u{2318}D"),
            ShortcutEntry(label: "Batch Operations", keys: "\u{21E7}\u{2318}B"),
            ShortcutEntry(label: "Smart Presets", keys: "\u{21E7}\u{2318}P"),
        ]),
        ShortcutSection(title: "Help", shortcuts: [
            ShortcutEntry(label: "Help Guide", keys: "\u{2318}?"),
            ShortcutEntry(label: "Keyboard Shortcuts", keys: "\u{2318}/"),
        ]),
        ShortcutSection(title: "Navigation", shortcuts: [
            ShortcutEntry(label: "Quick Look / View File", keys: "Space"),
        ]),
    ]
}
