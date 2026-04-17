import SwiftUI

struct ArchiveTimelineView: View {
    let archiveURL: URL
    @StateObject private var vm = ArchiveTimelineViewModel()
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("Archive Timeline")
                    .font(.title2).bold()
                Spacer()
                Button("Close") { dismiss() }
            }
            .padding()

            Divider()

            if vm.isLoading {
                VStack { Spacer(); ProgressView("Loading versions…"); Spacer() }
            } else if vm.versions.isEmpty {
                VStack(spacing: 12) {
                    Spacer()
                    Image(systemName: "clock.badge.questionmark").font(.system(size: 48)).foregroundColor(.secondary.opacity(0.4))
                    Text("No other versions found").font(.title3).foregroundColor(.secondary)
                    Text("ZipOrZoom looks for files with the same name pattern in the same folder.")
                        .font(.caption).foregroundColor(.secondary).multilineTextAlignment(.center)
                    Spacer()
                }
                .padding()
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(vm.versions.enumerated()), id: \.element.id) { index, version in
                            timelineNode(version: version, isFirst: index == 0)
                        }
                    }
                    .padding()
                }
            }

            if let diff = vm.diffResult {
                Divider()
                diffSummary(diff)
            }

            if vm.isDiffing {
                Divider()
                HStack { ProgressView().controlSize(.small); Text("Comparing…").font(.caption) }.padding(8)
            }

            if let error = vm.errorMessage {
                Text(error).foregroundColor(.red).font(.caption).padding()
            }
        }
        .frame(minWidth: 520, minHeight: 450)
        .task { await vm.load(for: archiveURL) }
    }

    @ViewBuilder
    private func timelineNode(version: ArchiveVersion, isFirst: Bool) -> some View {
        HStack(alignment: .top, spacing: 16) {
            // Timeline track
            VStack(spacing: 0) {
                Circle()
                    .fill(version.isCurrentVersion ? Color.blue : Color.secondary.opacity(0.5))
                    .frame(width: 12, height: 12)
                    .padding(.top, 4)
                Rectangle()
                    .fill(Color.secondary.opacity(0.2))
                    .frame(width: 2)
                    .frame(maxHeight: .infinity)
            }
            .frame(width: 12)

            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    if version.isCurrentVersion {
                        Text("Current").font(.caption).fontWeight(.semibold)
                            .padding(.horizontal, 6).padding(.vertical, 2)
                            .background(Color.blue.opacity(0.2)).foregroundColor(.blue).cornerRadius(4)
                    }
                    Text(version.creationDate, style: .date)
                        .font(.subheadline).fontWeight(version.isCurrentVersion ? .semibold : .regular)
                    Text(version.creationDate, style: .time)
                        .font(.caption).foregroundColor(.secondary)
                }
                HStack(spacing: 12) {
                    Label(formatSize(version.size), systemImage: "archivebox")
                        .font(.caption).foregroundColor(.secondary)
                    if let count = version.itemCount {
                        Label("\(count) items", systemImage: "doc")
                            .font(.caption).foregroundColor(.secondary)
                    }
                }

                HStack(spacing: 8) {
                    Button("Open") { vm.openVersion(version) }
                        .controlSize(.small)
                    if !version.isCurrentVersion {
                        Button("Compare with Current") {
                            Task { await vm.compareWithCurrent(version) }
                        }
                        .controlSize(.small)
                        .disabled(vm.isDiffing)
                    }
                }
            }
            .padding(.bottom, 16)
        }
    }

    @ViewBuilder
    private func diffSummary(_ result: ArchiveDiffResult) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Comparison Result").font(.caption).fontWeight(.semibold).foregroundColor(.secondary)
            HStack(spacing: 12) {
                Label("\(result.added.count) added",   systemImage: "plus.circle.fill").foregroundColor(.green)
                Label("\(result.removed.count) removed", systemImage: "minus.circle.fill").foregroundColor(.red)
                Label("\(result.changed.count) changed", systemImage: "pencil.circle.fill").foregroundColor(.orange)
            }
            .font(.caption)
        }
        .padding(10)
        .background(Color.secondary.opacity(0.05))
    }

    private func formatSize(_ bytes: Int64) -> String {
        if bytes < 1_048_576 { return "\(bytes / 1024) KB" }
        return String(format: "%.1f MB", Double(bytes) / 1_048_576)
    }
}
