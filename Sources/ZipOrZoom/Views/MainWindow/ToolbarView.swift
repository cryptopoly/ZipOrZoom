import SwiftUI

struct ToolbarView: View {
    @EnvironmentObject var vm: ArchiveBrowserViewModel

    var body: some View {
        HStack(spacing: 0) {
            // --- Archive Operations ---
            ToolbarGroup(label: "Archive") {
                ToolbarButton(icon: "plus.circle", label: "Add", shortcut: "N") {
                    vm.showCreateSheet = true
                }

                ToolbarButton(icon: "arrow.down.to.line", label: "Extract", shortcut: "E") {
                    vm.showExtractSheet = true
                }
                .disabled(vm.archiveURL == nil)

                ToolbarButton(icon: "checkmark.shield", label: "Test", shortcut: "T") {
                    vm.showTestSheet = true
                    Task { await vm.runTestArchive() }
                }
                .disabled(vm.archiveURL == nil)

                ToolbarButton(icon: "eye", label: "View", shortcut: nil) {
                    vm.viewSelectedFile()
                }
                .disabled(vm.selectedItems.isEmpty || vm.archiveURL == nil)

                ToolbarButton(icon: "trash", label: "Delete", shortcut: nil) {
                    vm.showDeleteConfirmation = true
                }
                .disabled(!vm.canDeleteFromArchive)
            }

            ToolbarDivider()

            // --- Browse & Search ---
            ToolbarGroup(label: "Browse") {
                ToolbarButton(icon: "magnifyingglass", label: "Find", shortcut: "F") {
                    vm.isSearchFocused = true
                }
                .disabled(vm.archiveURL == nil)

                ToolbarButton(
                    icon: vm.isFlatView ? "list.bullet.indent" : "list.bullet",
                    label: vm.isFlatView ? "Tree" : "Flat",
                    shortcut: "L"
                ) {
                    vm.isFlatView.toggle()
                }
                .disabled(vm.archiveURL == nil)

                ToolbarButton(icon: "info.circle", label: "Info", shortcut: "I") {
                    vm.showInfoPopover.toggle()
                }
                .disabled(vm.archiveURL == nil)
                .popover(isPresented: $vm.showInfoPopover) {
                    archiveInfoPopover
                }
            }

            ToolbarDivider()

            // --- Analysis & Tools ---
            ToolbarGroup(label: "Tools") {
                ToolbarButton(icon: "speedometer", label: "Bench", shortcut: nil) {
                    vm.showBenchmark = true
                }

                ToolbarButton(icon: "number.circle", label: "Hash", shortcut: nil) {
                    vm.showHashSheet = true
                }

                ToolbarButton(icon: "arrow.left.arrow.right.square", label: "Diff", shortcut: nil) {
                    vm.showDiffSheet = true
                }

                ToolbarButton(icon: "square.stack", label: "Batch", shortcut: nil) {
                    vm.showBatchSheet = true
                }

                ToolbarButton(icon: "arrow.triangle.2.circlepath", label: "Rezip", shortcut: nil) {
                    vm.showRecompressionSheet = true
                }

                ToolbarButton(icon: "clock", label: "History", shortcut: nil) {
                    vm.showTimelineSheet = true
                }
                .disabled(vm.archiveURL == nil)
            }

            Spacer()

            ToolbarButton(icon: "house", label: "Home", shortcut: nil) {
                vm.closeArchive()
            }
            .disabled(vm.archiveURL == nil)

            // Quick open button
            Button {
                let panel = NSOpenPanel()
                panel.allowedContentTypes = ArchiveFormat.allContentTypes
                panel.allowsMultipleSelection = false
                if panel.runModal() == .OK, let url = panel.url {
                    Task { await vm.openArchive(url: url) }
                }
            } label: {
                Image(systemName: "folder")
                    .font(.system(size: 14))
                    .foregroundColor(.secondary)
                    .frame(width: 32, height: 32)
                    .contentShape(Rectangle())
            }
            .buttonStyle(ToolbarIconButtonStyle())
            .help("Open Archive…")
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 2)
        .background(Color(nsColor: .windowBackgroundColor))
    }

    @ViewBuilder
    private var archiveInfoPopover: some View {
        if let meta = vm.archiveMetadata {
            VStack(alignment: .leading, spacing: 8) {
                Text("Archive Information").font(.headline)
                Divider()
                InfoRow(label: "Format", value: meta.format.displayName)
                InfoRow(label: "File", value: meta.fileURL.lastPathComponent)
                InfoRow(label: "Files", value: "\(meta.totalFiles)")
                InfoRow(label: "Folders", value: "\(meta.totalDirectories)")
                InfoRow(label: "Uncompressed", value: IconProvider.formatSize(meta.totalUncompressedSize))
                InfoRow(label: "Compressed", value: IconProvider.formatSize(meta.totalCompressedSize))
                if let ratio = meta.compressionRatio {
                    InfoRow(label: "Ratio", value: "\(Int(ratio * 100))%")
                }
                if meta.isPasswordProtected {
                    InfoRow(label: "Encrypted", value: "Yes")
                }
            }
            .padding()
            .frame(width: 280)
        }
    }
}

// MARK: - Toolbar Group

/// A labelled group of toolbar buttons with a subtle section label underneath.
struct ToolbarGroup<Content: View>: View {
    let label: String
    let content: Content

    init(label: String, @ViewBuilder content: () -> Content) {
        self.label = label
        self.content = content()
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 2) {
                content
            }
            Text(label)
                .font(.system(size: 9, weight: .medium))
                .foregroundColor(.secondary.opacity(0.6))
                .padding(.bottom, 2)
        }
    }
}

// MARK: - Toolbar Button

struct ToolbarButton: View {
    let icon: String
    let label: String
    let shortcut: String?
    let action: () -> Void

    @State private var isHovering = false
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            VStack(spacing: 2) {
                Image(systemName: icon)
                    .font(.system(size: 16))
                    .frame(height: 20)
                Text(label)
                    .font(.system(size: 10))
            }
            .frame(width: 48, height: 40)
            .foregroundColor(isEnabled ? (isHovering ? .primary : .primary.opacity(0.8)) : .secondary.opacity(0.35))
            .background(
                RoundedRectangle(cornerRadius: 6)
                    .fill(isHovering && isEnabled ? Color.primary.opacity(0.08) : Color.clear)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering in
            isHovering = hovering
        }
        .help(shortcut != nil ? "\(label) (\u{2318}\(shortcut!))" : label)
    }
}

/// A plain button style with hover feedback for icon-only buttons.
struct ToolbarIconButtonStyle: ButtonStyle {
    @State private var isHovering = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(
                RoundedRectangle(cornerRadius: 6)
                    .fill(configuration.isPressed ? Color.primary.opacity(0.12) : Color.clear)
            )
    }
}

// MARK: - Toolbar Divider

struct ToolbarDivider: View {
    var body: some View {
        Divider()
            .frame(height: 28)
            .padding(.horizontal, 6)
    }
}

// MARK: - Info Row

struct InfoRow: View {
    let label: String
    let value: String

    var body: some View {
        HStack {
            Text(label)
                .foregroundColor(.secondary)
                .frame(width: 100, alignment: .trailing)
            Text(value)
                .fontWeight(.medium)
        }
        .font(.callout)
    }
}
