import SwiftUI

struct AddWatchRuleView: View {
    let onAdd: (WatchRule) -> Void
    @Environment(\.dismiss) var dismiss

    @State private var folderURL: URL? = nil
    @State private var outputFormat: ArchiveFormat = .zip
    @State private var compressionLevel: Int = 5
    @State private var customDestination = false
    @State private var destinationURL: URL? = nil

    var canAdd: Bool { folderURL != nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Add Watch Rule")
                .font(.title2).bold()

            // Folder picker
            HStack {
                Text("Watch folder:")
                    .frame(width: 120, alignment: .trailing)
                Text(folderURL?.path ?? "Not selected")
                    .lineLimit(1).truncationMode(.middle)
                    .foregroundColor(folderURL != nil ? .primary : .secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button("Choose…") { chooseFolder() }
            }

            // Output format
            HStack {
                Text("Output format:")
                    .frame(width: 120, alignment: .trailing)
                Picker("", selection: $outputFormat) {
                    ForEach(ArchiveFormat.creatableFormats) { fmt in
                        Text(fmt.displayName).tag(fmt)
                    }
                }
                .labelsHidden()
                .frame(width: 150)
            }

            // Compression level
            HStack {
                Text("Compression:")
                    .frame(width: 120, alignment: .trailing)
                Slider(
                    value: Binding(
                        get: { Double(compressionLevel) },
                        set: { compressionLevel = Int($0) }
                    ),
                    in: 0...9, step: 1
                )
                Text("\(compressionLevel)")
                    .monospacedDigit().frame(width: 20)
            }

            // Custom destination
            Toggle("Custom output folder", isOn: $customDestination)
                .padding(.leading, 124)

            if customDestination {
                HStack {
                    Text("Save to:")
                        .frame(width: 120, alignment: .trailing)
                    Text(destinationURL?.path ?? "Same as watched folder")
                        .lineLimit(1).truncationMode(.middle)
                        .foregroundColor(destinationURL != nil ? .primary : .secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button("Choose…") { chooseDestination() }
                }
            }

            Text("ZipOrZoom will create a timestamped archive whenever the watched folder's contents change.")
                .font(.caption).foregroundColor(.secondary)

            HStack {
                Button("Cancel") { dismiss() }
                Spacer()
                Button("Add Rule") {
                    guard let url = folderURL else { return }
                    let rule = WatchRule(
                        folderURL: url,
                        outputFormat: outputFormat,
                        compressionLevel: compressionLevel,
                        destinationURL: customDestination ? destinationURL : nil
                    )
                    onAdd(rule)
                }
                .disabled(!canAdd)
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(width: 480)
    }

    private func chooseFolder() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.allowsMultipleSelection = false
        if panel.runModal() == .OK { folderURL = panel.url }
    }

    private func chooseDestination() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.allowsMultipleSelection = false
        if panel.runModal() == .OK { destinationURL = panel.url }
    }
}
