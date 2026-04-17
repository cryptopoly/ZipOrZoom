import SwiftUI

struct SplitArchiveView: View {
    let archiveURL: URL
    @State private var splitSize: String = "10"
    @State private var splitUnit: SplitArchiveService.SplitUnit = .megabytes
    @State private var isSplitting = false
    @State private var resultMessage: String? = nil
    @State private var isError = false
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Split Archive")
                .font(.title2).bold()

            Text("Archive: \(archiveURL.lastPathComponent)")
                .foregroundColor(.secondary)

            HStack {
                Text("Volume size:")
                    .frame(width: 90, alignment: .trailing)
                TextField("10", text: $splitSize)
                    .textFieldStyle(.roundedBorder)
                    .frame(width: 80)
                Picker("", selection: $splitUnit) {
                    ForEach(SplitArchiveService.SplitUnit.allCases, id: \.self) { unit in
                        Text(unit.rawValue).tag(unit)
                    }
                }
                .labelsHidden()
                .frame(width: 80)
            }

            if let msg = resultMessage {
                Text(msg)
                    .foregroundColor(isError ? .red : .green)
                    .font(.callout)
            }

            if isSplitting {
                HStack {
                    ProgressView().controlSize(.small)
                    Text("Splitting...").font(.caption).foregroundColor(.secondary)
                }
            }

            HStack {
                Spacer()
                Button("Cancel") { dismiss() }
                    .keyboardShortcut(.cancelAction)
                Button("Split") {
                    Task { await performSplit() }
                }
                .disabled(isSplitting || splitSize.isEmpty)
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(width: 420)
    }

    private func performSplit() async {
        isSplitting = true
        resultMessage = nil
        do {
            let bytes = SplitArchiveService.parseSplitSize(splitSize, unit: splitUnit)
            let parts = try await SplitArchiveService.split(archiveURL: archiveURL, chunkSizeBytes: bytes)
            resultMessage = "Split into \(parts.count) parts successfully"
            isError = false
        } catch {
            resultMessage = error.localizedDescription
            isError = true
        }
        isSplitting = false
    }
}
