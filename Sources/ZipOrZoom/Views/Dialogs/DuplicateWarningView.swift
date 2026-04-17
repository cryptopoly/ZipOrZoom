import SwiftUI

struct DuplicateWarningView: View {
    let groups: [DuplicateGroup]
    let onDeduplicate: ([URL]) -> Void
    let onIncludeAll: () -> Void
    let onCancel: () -> Void

    @State private var urlsToRemove: Set<URL> = []

    init(
        groups: [DuplicateGroup],
        onDeduplicate: @escaping ([URL]) -> Void,
        onIncludeAll: @escaping () -> Void,
        onCancel: @escaping () -> Void
    ) {
        self.groups = groups
        self.onDeduplicate = onDeduplicate
        self.onIncludeAll = onIncludeAll
        self.onCancel = onCancel
        var toRemove: Set<URL> = []
        for group in groups {
            for url in group.urls.dropFirst() { toRemove.insert(url) }
        }
        _urlsToRemove = State(initialValue: toRemove)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            header
            groupList
            footer
            actionButtons
        }
        .padding(20)
        .frame(width: 500)
    }

    private var header: some View {
        HStack(spacing: 8) {
            Image(systemName: "doc.on.doc.fill")
                .foregroundColor(.orange).font(.title2)
            VStack(alignment: .leading) {
                Text("Duplicate Files Detected").font(.headline)
                Text("\(groups.count) group(s) of duplicate files found")
                    .font(.subheadline).foregroundColor(.secondary)
            }
        }
    }

    private var groupList: some View {
        List {
            ForEach(groups) { group in
                Section("Group — \(formatSize(group.size)) each") {
                    ForEach(group.urls, id: \.self) { url in
                        urlRow(url)
                    }
                }
            }
        }
        .frame(minHeight: 120, maxHeight: 300)
    }

    private var footer: some View {
        Text("Unchecked files will be excluded from the archive.")
            .font(.caption).foregroundColor(.secondary)
    }

    private var actionButtons: some View {
        HStack {
            Button("Cancel", action: onCancel)
                .keyboardShortcut(.cancelAction)
            Spacer()
            Button("Include All", action: onIncludeAll)
            Button("Deduplicate") { onDeduplicate(Array(urlsToRemove)) }
                .keyboardShortcut(.defaultAction)
        }
    }

    @ViewBuilder
    private func urlRow(_ url: URL) -> some View {
        let isMarked = urlsToRemove.contains(url)
        HStack {
            Image(systemName: isMarked ? "xmark.circle.fill" : "checkmark.circle.fill")
                .foregroundColor(isMarked ? .red : .green)
            VStack(alignment: .leading) {
                Text(url.lastPathComponent).lineLimit(1)
                Text(url.deletingLastPathComponent().path)
                    .font(.caption).foregroundColor(.secondary).lineLimit(1)
            }
            Spacer()
            Toggle("", isOn: Binding(
                get: { !urlsToRemove.contains(url) },
                set: { keep in
                    if keep { urlsToRemove.remove(url) } else { urlsToRemove.insert(url) }
                }
            ))
            .labelsHidden()
        }
    }

    private func formatSize(_ bytes: Int64) -> String {
        if bytes < 1_048_576 { return "\(bytes / 1024) KB" }
        return String(format: "%.1f MB", Double(bytes) / 1_048_576)
    }
}
