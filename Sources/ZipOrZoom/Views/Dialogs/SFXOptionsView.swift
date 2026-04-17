import SwiftUI

struct SFXOptionsView: View {
    let archiveURL: URL
    @State private var title: String = "Self-Extracting Archive"
    @State private var isCreating = false
    @State private var resultMessage: String? = nil
    @State private var isError = false
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Create SFX Archive")
                .font(.title2).bold()

            Text("Source: \(archiveURL.lastPathComponent)")
                .foregroundColor(.secondary)

            if archiveURL.pathExtension.lowercased() != "zip" {
                HStack {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundColor(.orange)
                    Text("SFX creation is only supported for ZIP archives")
                        .font(.callout)
                }
            }

            HStack {
                Text("Title:")
                    .frame(width: 60, alignment: .trailing)
                TextField("Archive Title", text: $title)
                    .textFieldStyle(.roundedBorder)
            }

            Text("This creates a self-extracting .sh script that can be run on any Mac or Linux system with unzip installed.")
                .font(.caption)
                .foregroundColor(.secondary)

            if let msg = resultMessage {
                Text(msg)
                    .foregroundColor(isError ? .red : .green)
                    .font(.callout)
            }

            if isCreating {
                HStack {
                    ProgressView().controlSize(.small)
                    Text("Creating SFX...").font(.caption).foregroundColor(.secondary)
                }
            }

            HStack {
                Spacer()
                Button("Cancel") { dismiss() }
                    .keyboardShortcut(.cancelAction)
                Button("Create") {
                    Task { await createSFX() }
                }
                .disabled(isCreating || archiveURL.pathExtension.lowercased() != "zip")
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(width: 450)
    }

    private func createSFX() async {
        isCreating = true
        resultMessage = nil
        do {
            let outputName = archiveURL.deletingPathExtension().lastPathComponent + ".sh"
            let outputURL = archiveURL.deletingLastPathComponent().appendingPathComponent(outputName)
            try SFXService.createSFX(from: archiveURL, outputURL: outputURL, title: title)
            resultMessage = "Created: \(outputName)"
            isError = false
        } catch {
            resultMessage = error.localizedDescription
            isError = true
        }
        isCreating = false
    }
}
