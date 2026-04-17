import SwiftUI

struct FileListView: View {
    @EnvironmentObject var vm: ArchiveBrowserViewModel

    var body: some View {
        Table(vm.displayedItems, selection: $vm.selectedItems) {
            TableColumn("Name") { item in
                HStack(spacing: 6) {
                    Image(systemName: IconProvider.icon(for: item))
                        .foregroundColor(IconProvider.color(for: item))
                        .frame(width: 16)
                    Text(isFlatViewPath(for: item))
                        .lineLimit(1)
                }
                .draggable(item.name) {
                    Label(item.name, systemImage: IconProvider.icon(for: item))
                }
            }
            .width(min: 180, ideal: 300)

            TableColumn("Size") { item in
                Text(item.isDirectory ? "" : IconProvider.formatSize(item.size))
                    .foregroundColor(.secondary)
                    .monospacedDigit()
            }
            .width(min: 60, ideal: 80)

            TableColumn("Compressed") { item in
                Text(item.compressedSize > 0 ? IconProvider.formatSize(item.compressedSize) : "")
                    .foregroundColor(.secondary)
                    .monospacedDigit()
            }
            .width(min: 60, ideal: 90)

            TableColumn("Ratio") { item in
                if let ratio = item.compressionRatio {
                    Text("\(Int(ratio * 100))%")
                        .foregroundColor(.secondary)
                        .monospacedDigit()
                }
            }
            .width(min: 40, ideal: 55)

            TableColumn("Date") { item in
                if let date = item.modificationDate {
                    Text(date, style: .date)
                        .foregroundColor(.secondary)
                }
            }
            .width(min: 70, ideal: 100)

            TableColumn("Method") { item in
                Text(item.compressionMethod ?? "")
                    .foregroundColor(.secondary)
                    .font(.caption)
            }
            .width(min: 50, ideal: 70)

            TableColumn("CRC") { item in
                Text(item.crc ?? "")
                    .foregroundColor(.secondary)
                    .font(.system(.caption, design: .monospaced))
            }
            .width(min: 60, ideal: 75)
        }
        .contextMenu(forSelectionType: ArchiveItem.ID.self) { selectedIDs in
            contextMenuItems(for: selectedIDs)
        } primaryAction: { selectedIDs in
            handlePrimaryAction(for: selectedIDs)
        }
        .tableStyle(.inset(alternatesRowBackgrounds: true))
        .onSpaceKey {
            vm.quickLookSelectedFile()
        }
    }

    /// In flat view, show the full path; in normal view, show just the name.
    private func isFlatViewPath(for item: ArchiveItem) -> String {
        vm.isFlatView ? item.path : item.name
    }

    @ViewBuilder
    private func contextMenuItems(for selectedIDs: Set<ArchiveItem.ID>) -> some View {
        Button("Extract Selected...") {
            vm.showExtractSheet = true
        }

        Button("View") {
            if let id = selectedIDs.first,
               let item = vm.allItems.first(where: { $0.id == id }) {
                vm.viewFile(item: item)
            }
        }
        .disabled(selectedIDs.count != 1)

        if vm.canDeleteFromArchive {
            Button("Delete from Archive", role: .destructive) {
                vm.showDeleteConfirmation = true
            }
        }

        Divider()

        Button("Copy Path") {
            let paths = vm.allItems
                .filter { selectedIDs.contains($0.id) }
                .map(\.path)
                .joined(separator: "\n")
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(paths, forType: .string)
        }

        Divider()

        if vm.archiveURL != nil {
            Button("Reveal Archive in Finder") {
                vm.revealInFinder()
            }

            Button("Open in Terminal") {
                vm.openInTerminal()
            }

            Divider()
        }

        Button("Select All") {
            vm.selectedItems = Set(vm.displayedItems.map(\.id))
        }
    }

    private func handlePrimaryAction(for selectedIDs: Set<ArchiveItem.ID>) {
        guard let id = selectedIDs.first,
              let item = vm.displayedItems.first(where: { $0.id == id }) else { return }
        vm.navigateInto(item: item)
    }
}
