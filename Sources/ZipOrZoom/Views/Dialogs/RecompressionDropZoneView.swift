import SwiftUI
import UniformTypeIdentifiers

struct RecompressionDropZoneView: View {
    @StateObject private var vm = RecompressionViewModel()
    @Environment(\.dismiss) var dismiss
    @State private var isTargeted = false
    @State private var droppedURL: URL? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Recompress Archive")
                    .font(.title2).bold()
                Spacer()
                Button("Close") { dismiss() }
            }

            // Drop zone
            ZStack {
                RoundedRectangle(cornerRadius: 12)
                    .strokeBorder(
                        isTargeted ? Color.blue : Color.secondary.opacity(0.4),
                        style: StrokeStyle(lineWidth: 2, dash: [6])
                    )
                    .background(
                        RoundedRectangle(cornerRadius: 12)
                            .fill(isTargeted ? Color.blue.opacity(0.06) : Color.secondary.opacity(0.04))
                    )

                VStack(spacing: 10) {
                    Image(systemName: droppedURL != nil ? "archivebox.fill" : "arrow.down.doc")
                        .font(.system(size: 40))
                        .foregroundColor(droppedURL != nil ? .blue : .secondary.opacity(0.5))

                    if let url = droppedURL {
                        Text(url.lastPathComponent)
                            .font(.subheadline).fontWeight(.medium)
                        Text(url.deletingLastPathComponent().path)
                            .font(.caption).foregroundColor(.secondary).lineLimit(1).truncationMode(.middle)
                    } else {
                        Text("Drop an archive here")
                            .font(.subheadline).foregroundColor(.secondary)
                        Text("ZIP, RAR, 7Z, TAR, GZ…")
                            .font(.caption).foregroundColor(.secondary.opacity(0.7))
                    }
                }
                .padding()
            }
            .frame(height: 150)
            .onDrop(of: [.fileURL], isTargeted: $isTargeted) { providers in
                handleDrop(providers)
                return true
            }

            // Browse button
            Button("Browse for Archive…") { chooseFile() }
                .frame(maxWidth: .infinity)

            // Target format
            HStack {
                Text("Convert to:")
                    .frame(width: 90, alignment: .trailing)
                Picker("", selection: $vm.targetFormat) {
                    Text("Choose…").tag(Optional<ArchiveFormat>.none)
                    ForEach(ArchiveFormat.creatableFormats) { fmt in
                        Text(fmt.displayName).tag(Optional(fmt))
                    }
                }
                .labelsHidden()
                .frame(width: 160)
            }

            // Progress / result
            if vm.isRecompressing {
                HStack(spacing: 8) {
                    ProgressView().controlSize(.small)
                    Text(vm.progress).font(.caption).foregroundColor(.secondary)
                }
            } else if !vm.progress.isEmpty {
                HStack(spacing: 6) {
                    Image(systemName: "checkmark.circle.fill").foregroundColor(.green)
                    Text(vm.progress).font(.caption)
                    if let out = vm.lastOutputURL {
                        Button("Reveal") { NSWorkspace.shared.selectFile(out.path, inFileViewerRootedAtPath: "") }
                            .font(.caption)
                    }
                }
            }

            if let err = vm.errorMessage {
                Text(err).foregroundColor(.red).font(.caption)
            }

            HStack {
                Spacer()
                Button("Recompress") {
                    guard let url = droppedURL, let fmt = vm.targetFormat else { return }
                    Task { await vm.recompress(sourceURL: url, toFormat: fmt) }
                }
                .disabled(droppedURL == nil || vm.targetFormat == nil || vm.isRecompressing)
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(minWidth: 480, minHeight: 380)
    }

    private func handleDrop(_ providers: [NSItemProvider]) {
        guard let provider = providers.first else { return }
        provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier) { item, _ in
            guard let data = item as? Data,
                  let url = URL(dataRepresentation: data, relativeTo: nil) else { return }
            DispatchQueue.main.async { droppedURL = url }
        }
    }

    private func chooseFile() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = ArchiveFormat.allContentTypes
        panel.allowsMultipleSelection = false
        if panel.runModal() == .OK { droppedURL = panel.url }
    }
}
