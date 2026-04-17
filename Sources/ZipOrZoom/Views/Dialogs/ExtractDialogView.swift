import SwiftUI

struct ExtractDialogView: View {
    @StateObject var vm: ExtractViewModel
    @Environment(\.dismiss) var dismiss

    init(archiveURL: URL, selectedPaths: [String], password: String? = nil) {
        _vm = StateObject(wrappedValue: ExtractViewModel(
            archiveURL: archiveURL,
            selectedPaths: selectedPaths,
            password: password
        ))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Extract Archive")
                .font(.title2).bold()

            Text("Archive: \(vm.archiveURL.lastPathComponent)")
                .foregroundColor(.secondary)

            if !vm.selectedPaths.isEmpty {
                Text("Extracting \(vm.selectedPaths.count) selected item(s)")
                    .font(.callout)
                    .foregroundColor(.secondary)
            }

            // Destination
            HStack {
                Text("Destination:")
                    .frame(width: 90, alignment: .trailing)
                TextField("", text: Binding(
                    get: { vm.destinationURL.path },
                    set: { vm.destinationURL = URL(fileURLWithPath: $0) }
                ))
                .textFieldStyle(.roundedBorder)
                .truncationMode(.middle)

                Button("Browse...") { vm.browseDestination() }
            }

            // Options
            VStack(alignment: .leading, spacing: 6) {
                Toggle("Overwrite existing files", isOn: $vm.overwriteExisting)
                Toggle("Preserve file permissions", isOn: $vm.preservePermissions)
                Toggle("Open folder after extraction", isOn: $vm.openAfterExtraction)
            }
            .padding(.leading, 94)

            if let error = vm.errorMessage {
                Text(error)
                    .foregroundColor(.red)
                    .font(.caption)
            }

            if vm.isExtracting {
                HStack {
                    ProgressView()
                        .controlSize(.small)
                    Text(vm.progress)
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
            }

            // Buttons
            HStack {
                Spacer()
                Button("Cancel") { dismiss() }
                    .keyboardShortcut(.cancelAction)
                Button("Extract") {
                    Task {
                        if await vm.extract() {
                            dismiss()
                        }
                    }
                }
                .disabled(vm.isExtracting)
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(width: 520)
    }
}
