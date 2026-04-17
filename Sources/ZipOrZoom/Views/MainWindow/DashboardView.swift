import SwiftUI
import UniformTypeIdentifiers

struct DashboardView: View {
    @EnvironmentObject var vm: ArchiveBrowserViewModel
    @EnvironmentObject var prefs: PreferencesViewModel
    @ObservedObject private var healthService = HealthDashboardService.shared
    @ObservedObject private var watchService = WatchFolderService.shared

    @State private var isCompressing = false
    @State private var compressStatus: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                header
                quickActions
                quickCompressZone
                recentArchivesSection
                watchFoldersSection
                formatFooter
            }
            .padding(24)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .textBackgroundColor))
    }

    // MARK: - Header

    private var header: some View {
        HStack(spacing: 14) {
            Image(systemName: "doc.zipper")
                .font(.system(size: 36))
                .foregroundStyle(
                    LinearGradient(
                        colors: [.blue.opacity(0.7), .purple.opacity(0.5)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
            VStack(alignment: .leading, spacing: 2) {
                Text("ZipOrZoom")
                    .font(.title2).fontWeight(.bold)
                Text("Archive manager for macOS")
                    .font(.callout).foregroundColor(.secondary)
            }
            Spacer()
        }
    }

    // MARK: - Quick Actions

    private var quickActions: some View {
        HStack(spacing: 12) {
            DashboardActionButton(icon: "folder", label: "Open Archive", shortcut: "\u{2318}O") {
                let panel = NSOpenPanel()
                panel.allowedContentTypes = ArchiveFormat.allContentTypes
                panel.allowsMultipleSelection = false
                if panel.runModal() == .OK, let url = panel.url {
                    Task { await vm.openArchive(url: url) }
                }
            }
            DashboardActionButton(icon: "plus.circle", label: "Create New", shortcut: "\u{2318}N") {
                vm.showCreateSheet = true
            }
            DashboardActionButton(icon: "questionmark.circle", label: "Help Guide", shortcut: "\u{2318}?") {
                vm.showHelpGuide = true
            }
        }
    }

    // MARK: - Quick Compress Drop Zone

    private var quickCompressZone: some View {
        VStack(spacing: 8) {
            ZStack {
                RoundedRectangle(cornerRadius: 12)
                    .strokeBorder(style: StrokeStyle(lineWidth: 2, dash: [8, 4]))
                    .foregroundColor(.secondary.opacity(0.3))
                    .frame(height: 80)

                if isCompressing {
                    HStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Compressing\u{2026}").foregroundColor(.secondary)
                    }
                } else {
                    VStack(spacing: 4) {
                        Image(systemName: "arrow.down.doc")
                            .font(.system(size: 24))
                            .foregroundColor(.secondary.opacity(0.5))
                        Text("Drop files here to compress instantly")
                            .font(.callout).foregroundColor(.secondary)
                    }
                }
            }
            .onDrop(of: [.fileURL], isTargeted: nil) { providers in
                handleQuickCompress(providers: providers)
                return true
            }

            if let status = compressStatus {
                Text(status)
                    .font(.caption)
                    .foregroundColor(status.contains("Error") ? .red : .green)
            }
        }
    }

    // MARK: - Recent Archives

    private var recentArchivesSection: some View {
        Group {
            if !vm.recentArchives.isEmpty {
                DashboardSection(title: "Recent Archives", icon: "clock") {
                    VStack(spacing: 0) {
                        ForEach(vm.recentArchives.prefix(8), id: \.self) { url in
                            Button {
                                Task { await vm.openArchive(url: url) }
                            } label: {
                                HStack(spacing: 8) {
                                    healthBadge(for: url)
                                    Image(systemName: "doc.zipper")
                                        .font(.caption)
                                        .foregroundColor(.secondary)
                                    Text(url.lastPathComponent)
                                        .lineLimit(1)
                                    Spacer()
                                    Text(url.deletingLastPathComponent().lastPathComponent)
                                        .font(.caption)
                                        .foregroundColor(.secondary)
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)

                            if url != vm.recentArchives.prefix(8).last {
                                Divider().padding(.leading, 36)
                            }
                        }
                    }
                    .background(
                        RoundedRectangle(cornerRadius: 8)
                            .fill(Color(nsColor: .controlBackgroundColor))
                    )
                }
            }
        }
    }

    // MARK: - Watch Folders

    private var watchFoldersSection: some View {
        Group {
            let activeRules = watchService.rules.filter(\.isEnabled)
            if !activeRules.isEmpty || !watchService.recentActivity.isEmpty {
                DashboardSection(title: "Watch Folders", icon: "eye") {
                    VStack(alignment: .leading, spacing: 8) {
                        // Active rules summary
                        HStack {
                            Text("\(activeRules.count) active folder(s)")
                                .font(.callout)
                                .foregroundColor(.secondary)
                            Spacer()
                            Button("Manage") { vm.showWatchFoldersSheet = true }
                                .controlSize(.small)
                        }

                        // Recent activity
                        if !watchService.recentActivity.isEmpty {
                            ForEach(watchService.recentActivity.prefix(3)) { activity in
                                HStack(spacing: 8) {
                                    activityStatusIcon(activity.status)
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(activity.folderName)
                                            .font(.callout)
                                            .lineLimit(1)
                                        Text(activity.timestamp, style: .relative)
                                            .font(.caption2)
                                            .foregroundColor(.secondary)
                                    }
                                    Spacer()
                                }
                                .padding(.vertical, 2)
                            }
                        }
                    }
                    .padding(10)
                    .background(
                        RoundedRectangle(cornerRadius: 8)
                            .fill(Color(nsColor: .controlBackgroundColor))
                    )
                }
            }
        }
    }

    // MARK: - Footer

    private var formatFooter: some View {
        Text("ZIP \u{2022} TAR \u{2022} GZ \u{2022} BZ2 \u{2022} XZ \u{2022} RAR \u{2022} 7Z \u{2022} ZSTD \u{2022} Brotli \u{2022} LZ4")
            .font(.caption2)
            .foregroundColor(.secondary.opacity(0.5))
    }

    // MARK: - Helpers

    @ViewBuilder
    private func healthBadge(for url: URL) -> some View {
        let entry = healthService.entries.first(where: { $0.archivePath == url.path })
        if let entry = entry {
            Circle()
                .fill(entry.lastResult == true ? Color.green :
                      entry.lastResult == false ? Color.red : Color.gray)
                .frame(width: 8, height: 8)
                .help(entry.lastResult == true ? "Healthy" :
                      entry.lastResult == false ? "Failed integrity check" : "Not yet checked")
        } else {
            Circle()
                .fill(Color.clear)
                .frame(width: 8, height: 8)
        }
    }

    @ViewBuilder
    private func activityStatusIcon(_ status: WatchActivity.ActivityStatus) -> some View {
        switch status {
        case .running:
            ProgressView().controlSize(.mini)
        case .success:
            Image(systemName: "checkmark.circle.fill").foregroundColor(.green).font(.caption)
        case .failure:
            Image(systemName: "xmark.circle.fill").foregroundColor(.red).font(.caption)
        }
    }

    private func handleQuickCompress(providers: [NSItemProvider]) {
        var urls: [URL] = []
        let group = DispatchGroup()

        for provider in providers {
            group.enter()
            provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier) { data, _ in
                defer { group.leave() }
                guard let data = data as? Data,
                      let url = URL(dataRepresentation: data, relativeTo: nil) else { return }
                urls.append(url)
            }
        }

        group.notify(queue: .main) {
            guard !urls.isEmpty else { return }
            Task { @MainActor in
                isCompressing = true
                compressStatus = nil
                let format = ArchiveFormat(rawValue: prefs.defaultFormat) ?? .zip
                let firstName = urls.count == 1 ? urls[0].deletingPathExtension().lastPathComponent : "Archive"
                let ext = format.fileExtensions.first ?? "zip"
                let outputURL = urls[0].deletingLastPathComponent()
                    .appendingPathComponent("\(firstName).\(ext)")
                let options = CreateArchiveOptions(
                    format: format,
                    compressionLevel: prefs.defaultCompressionLevel
                )
                do {
                    try await ArchiveService.createArchive(at: outputURL, from: urls, options: options)
                    compressStatus = "Created \(outputURL.lastPathComponent)"
                    RecentArchivesManager.recordOpen(outputURL)
                    vm.recentArchives = RecentArchivesManager.recentURLs
                } catch {
                    compressStatus = "Error: \(error.localizedDescription)"
                }
                isCompressing = false
            }
        }
    }
}

// MARK: - Reusable Components

struct DashboardActionButton: View {
    let icon: String
    let label: String
    let shortcut: String
    let action: () -> Void
    @State private var isHovering = false

    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: icon)
                    .font(.system(size: 20))
                Text(label)
                    .font(.callout)
                    .fontWeight(.medium)
                Text(shortcut)
                    .font(.caption2)
                    .foregroundColor(.secondary)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 80)
            .background(
                RoundedRectangle(cornerRadius: 10)
                    .fill(isHovering ? Color.accentColor.opacity(0.1) : Color(nsColor: .controlBackgroundColor))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(isHovering ? Color.accentColor.opacity(0.4) : Color(nsColor: .separatorColor), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
        .onHover { isHovering = $0 }
    }
}

struct DashboardSection<Content: View>: View {
    let title: String
    let icon: String
    let content: Content

    init(title: String, icon: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.icon = icon
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: icon)
                    .foregroundColor(.secondary)
                Text(title)
                    .font(.headline)
                    .foregroundColor(.secondary)
            }
            content
        }
    }
}
