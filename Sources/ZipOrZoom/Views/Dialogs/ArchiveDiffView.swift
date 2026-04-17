import SwiftUI

struct ArchiveDiffView: View {
    @StateObject private var vm = ArchiveDiffViewModel()
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Compare Archives")
                .font(.title2).bold()

            // File pickers
            HStack(spacing: 12) {
                archivePicker(label: "Left:", url: vm.leftURL, action: vm.chooseLeft)
                Image(systemName: "arrow.left.arrow.right")
                    .foregroundColor(.secondary)
                archivePicker(label: "Right:", url: vm.rightURL, action: vm.chooseRight)
            }

            if let result = vm.diffResult {
                if !result.hasChanges {
                    HStack {
                        Image(systemName: "checkmark.circle.fill").foregroundColor(.green)
                        Text("Archives are identical").fontWeight(.medium)
                    }
                } else {
                    // Summary badges
                    HStack(spacing: 12) {
                        summaryBadge("\(result.added.count) Added",   color: .green)
                        summaryBadge("\(result.removed.count) Removed", color: .red)
                        summaryBadge("\(result.changed.count) Changed", color: .orange)
                    }

                    List {
                        if !result.added.isEmpty {
                            Section("Added (\(result.added.count))") {
                                ForEach(result.added) { item in
                                    diffRow(item.name, detail: formatSize(item.size), color: .green, icon: "plus.circle.fill")
                                }
                            }
                        }
                        if !result.removed.isEmpty {
                            Section("Removed (\(result.removed.count))") {
                                ForEach(result.removed) { item in
                                    diffRow(item.name, detail: formatSize(item.size), color: .red, icon: "minus.circle.fill")
                                }
                            }
                        }
                        if !result.changed.isEmpty {
                            Section("Changed (\(result.changed.count))") {
                                ForEach(result.changed) { entry in
                                    diffRow(entry.left.name,
                                            detail: entry.reasons.map(\.rawValue).joined(separator: ", "),
                                            color: .orange, icon: "pencil.circle.fill")
                                }
                            }
                        }
                    }
                    .frame(minHeight: 200)
                }
            }

            if let error = vm.errorMessage {
                Text(error).foregroundColor(.red).font(.caption)
            }

            if vm.isComputing {
                HStack { ProgressView().controlSize(.small); Text("Comparing…").font(.caption).foregroundColor(.secondary) }
            }

            HStack {
                Spacer()
                Button("Close") { dismiss() }
                Button("Compare") { Task { await vm.compare() } }
                    .disabled(!vm.canCompare || vm.isComputing)
                    .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(minWidth: 600, minHeight: 400)
    }

    @ViewBuilder
    private func archivePicker(label: String, url: URL?, action: @escaping () -> Void) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.caption).foregroundColor(.secondary)
            Button(url?.lastPathComponent ?? "Choose archive…", action: action)
                .lineLimit(1)
                .truncationMode(.middle)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func summaryBadge(_ text: String, color: Color) -> some View {
        Text(text)
            .font(.caption).fontWeight(.semibold)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(color.opacity(0.15))
            .foregroundColor(color)
            .cornerRadius(8)
    }

    private func diffRow(_ name: String, detail: String, color: Color, icon: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: icon).foregroundColor(color).font(.caption)
            Text(name).lineLimit(1)
            Spacer()
            Text(detail).font(.caption).foregroundColor(.secondary)
        }
    }

    private func formatSize(_ bytes: Int64) -> String {
        if bytes < 1024 { return "\(bytes) B" }
        if bytes < 1_048_576 { return "\(bytes / 1024) KB" }
        return String(format: "%.1f MB", Double(bytes) / 1_048_576)
    }
}
