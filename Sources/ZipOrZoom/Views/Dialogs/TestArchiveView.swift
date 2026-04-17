import SwiftUI

struct TestArchiveView: View {
    let result: (success: Bool, output: String)?
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(spacing: 16) {
            if let result = result {
                Image(systemName: result.success ? "checkmark.circle.fill" : "xmark.circle.fill")
                    .font(.system(size: 48))
                    .foregroundColor(result.success ? .green : .red)

                Text(result.success ? "Archive is OK" : "Archive has errors")
                    .font(.title3)
                    .fontWeight(.semibold)

                ScrollView {
                    Text(result.output)
                        .font(.system(.caption, design: .monospaced))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .textSelection(.enabled)
                }
                .frame(height: 200)
                .background(Color(nsColor: .textBackgroundColor))
                .cornerRadius(6)
            } else {
                ProgressView()
                    .controlSize(.large)
                Text("Testing archive...")
                    .foregroundColor(.secondary)
            }

            Button("Close") { dismiss() }
                .keyboardShortcut(.defaultAction)
        }
        .padding(20)
        .frame(width: 450)
    }
}
