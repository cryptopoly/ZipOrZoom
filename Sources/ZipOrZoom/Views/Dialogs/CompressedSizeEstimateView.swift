import SwiftUI

struct CompressedSizeEstimateView: View {
    let sourceURLs: [URL]
    let format: ArchiveFormat
    let compressionLevel: Int
    @Environment(\.dismiss) var dismiss

    @State private var isLoading = true
    @State private var estimatedBytes: Int64? = nil
    @State private var originalBytes: Int64 = 0

    var body: some View {
        VStack(spacing: 20) {
            Text("Estimated Compressed Size")
                .font(.title2).bold()

            if isLoading {
                VStack(spacing: 12) {
                    ProgressView()
                    Text("Sampling files…")
                        .font(.caption).foregroundColor(.secondary)
                }
                .frame(height: 80)
            } else if let est = estimatedBytes {
                VStack(spacing: 8) {
                    HStack(spacing: 32) {
                        statBox(label: "Original", value: formatSize(originalBytes), color: .secondary)
                        Image(systemName: "arrow.right").foregroundColor(.secondary)
                        statBox(label: "Estimated", value: formatSize(est), color: .blue)
                    }

                    let ratio = originalBytes > 0
                        ? Int((1.0 - Double(est) / Double(originalBytes)) * 100)
                        : 0
                    Text("~\(max(0, ratio))% space saving")
                        .font(.headline)
                        .foregroundColor(ratio > 10 ? .green : .secondary)

                    Text("Format: \(format.displayName)  •  Level: \(compressionLevel)  •  Files: \(sourceURLs.count)")
                        .font(.caption2).foregroundColor(.secondary)

                    Text("This is an estimate based on a content sample. Actual size may vary.")
                        .font(.caption).foregroundColor(.secondary)
                        .multilineTextAlignment(.center)
                }
            } else {
                Text("Could not estimate size for the selected files.")
                    .foregroundColor(.secondary).font(.caption)
            }

            Button("Done") { dismiss() }
                .keyboardShortcut(.defaultAction)
        }
        .padding(24)
        .frame(width: 380)
        .task { await estimate() }
    }

    private func estimate() async {
        isLoading = true
        originalBytes = sourceURLs.reduce(0) { $0 + CompressionEstimator.recursiveSize($1) }
        estimatedBytes = await CompressionEstimator.estimate(
            urls: sourceURLs,
            format: format,
            level: compressionLevel
        )
        isLoading = false
    }

    private func statBox(label: String, value: String, color: Color) -> some View {
        VStack(spacing: 4) {
            Text(label).font(.caption).foregroundColor(.secondary)
            Text(value).font(.title3).fontWeight(.semibold).foregroundColor(color)
        }
        .frame(width: 100)
    }

    private func formatSize(_ bytes: Int64) -> String {
        if bytes < 1024 { return "\(bytes) B" }
        if bytes < 1_048_576 { return "\(bytes / 1024) KB" }
        if bytes < 1_073_741_824 { return String(format: "%.1f MB", Double(bytes) / 1_048_576) }
        return String(format: "%.2f GB", Double(bytes) / 1_073_741_824)
    }
}
