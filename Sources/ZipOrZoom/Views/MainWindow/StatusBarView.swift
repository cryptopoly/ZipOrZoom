import SwiftUI

struct StatusBarView: View {
    @EnvironmentObject var vm: ArchiveBrowserViewModel

    var body: some View {
        HStack(spacing: 0) {
            // Left: status message + loading
            HStack(spacing: 6) {
                if vm.isLoading {
                    ProgressView()
                        .controlSize(.mini)
                }
                Text(vm.statusMessage)
                    .lineLimit(1)
            }

            Spacer()

            // Centre: archive metadata
            if let meta = vm.archiveMetadata {
                HStack(spacing: 10) {
                    StatusPill(icon: "doc.zipper", text: meta.format.displayName)

                    if meta.isPasswordProtected {
                        StatusPill(icon: "lock.fill", text: "Encrypted")
                    }

                    StatusPill(
                        icon: "doc.text",
                        text: "\(meta.totalFiles) files, \(meta.totalDirectories) folders"
                    )

                    StatusPill(
                        icon: "internaldrive",
                        text: IconProvider.formatSize(meta.totalUncompressedSize)
                    )
                }
            }

            // Right: selection info
            if !vm.selectedItems.isEmpty {
                Spacer()
                    .frame(maxWidth: 16)

                selectionInfo
            }
        }
        .font(.caption)
        .foregroundColor(.secondary)
        .padding(.horizontal, 10)
        .padding(.vertical, 4)
        .background(Color(nsColor: .windowBackgroundColor))
    }

    @ViewBuilder
    private var selectionInfo: some View {
        HStack(spacing: 4) {
            Text("\(vm.selectedItems.count) selected")
                .fontWeight(.medium)
            if vm.selectedSizeTotal > 0 {
                Text("\u{2022}")
                Text(IconProvider.formatSize(vm.selectedSizeTotal))
                if vm.selectedCompressedTotal > 0 {
                    Text("\u{2192}")
                    Text(IconProvider.formatSize(vm.selectedCompressedTotal))
                }
            }
        }
    }
}

// MARK: - Status Pill

private struct StatusPill: View {
    let icon: String
    let text: String

    var body: some View {
        Label(text, systemImage: icon)
            .labelStyle(.titleAndIcon)
    }
}
