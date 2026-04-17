import SwiftUI

struct AboutView: View {
    @Environment(\.dismiss) var dismiss
    @StateObject private var updateVM = UpdateViewModel()

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "doc.zipper")
                .font(.system(size: 64))
                .foregroundStyle(
                    LinearGradient(
                        colors: [.blue, .purple],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )

            Text("ZipOrZoom")
                .font(.title)
                .fontWeight(.bold)

            Text("Version \(AppVersion.current)")
                .font(.callout)
                .foregroundColor(.secondary)

            Divider()
                .frame(width: 200)

            Text("A macOS archive manager")
                .font(.callout)

            VStack(spacing: 4) {
                Text("Supported formats:")
                    .font(.caption)
                    .foregroundColor(.secondary)
                Text("ZIP, TAR, GZ, BZ2, XZ, RAR")
                    .font(.caption)
                    .foregroundColor(.secondary)
                    .fontWeight(.medium)
            }

            VStack(spacing: 2) {
                Text("Features:")
                    .font(.caption).foregroundColor(.secondary)
                Text("Browse, Extract, Create, Test, Encrypt")
                    .font(.caption).foregroundColor(.secondary)
                Text("Split Archives, SFX, Benchmark")
                    .font(.caption).foregroundColor(.secondary)
            }

            Spacer().frame(height: 4)

            if updateVM.isChecking {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.mini)
                    Text("Checking…").font(.caption).foregroundColor(.secondary)
                }
            } else {
                Button("Check for Updates…") {
                    Task { await updateVM.checkForUpdate() }
                }
                .font(.callout)
            }

            if let error = updateVM.error {
                Text(error).font(.caption).foregroundColor(.red)
            }

            Spacer().frame(height: 4)

            Button("Close") { dismiss() }
                .keyboardShortcut(.defaultAction)
        }
        .padding(30)
        .frame(width: 320)
    }
}
