import SwiftUI

struct UpdateAvailableView: View {
    @EnvironmentObject var vm: UpdateViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            header
            releaseNotes
            progressSection
            errorSection
            actionButtons
        }
        .padding(24)
        .frame(width: 420)
    }

    private var header: some View {
        HStack(spacing: 12) {
            Image(systemName: "arrow.down.app.fill")
                .font(.system(size: 36))
                .foregroundColor(.blue)

            VStack(alignment: .leading, spacing: 2) {
                Text("Update Available")
                    .font(.title2).bold()
                if let manifest = vm.manifest {
                    Text("Version \(manifest.version) is ready to install")
                        .font(.subheadline).foregroundColor(.secondary)
                    Text("You are running version \(AppVersion.current)")
                        .font(.caption).foregroundColor(.secondary)
                }
            }
        }
    }

    @ViewBuilder
    private var releaseNotes: some View {
        if let notes = vm.manifest?.releaseNotes, !notes.isEmpty {
            GroupBox("What's New") {
                ScrollView {
                    Text(notes)
                        .font(.callout)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .textSelection(.enabled)
                }
                .frame(maxHeight: 120)
            }
        }
    }

    @ViewBuilder
    private var progressSection: some View {
        if vm.isDownloading {
            VStack(alignment: .leading, spacing: 4) {
                ProgressView(value: vm.downloadProgress)
                Text("Downloading… \(Int(vm.downloadProgress * 100))%")
                    .font(.caption).foregroundColor(.secondary)
            }
        }
        if vm.isInstalling {
            HStack(spacing: 8) {
                ProgressView().controlSize(.small)
                Text("Installing and relaunching…")
                    .font(.caption).foregroundColor(.secondary)
            }
        }
    }

    @ViewBuilder
    private var errorSection: some View {
        if let error = vm.error {
            Text(error)
                .foregroundColor(.red)
                .font(.caption)
        }
    }

    private var actionButtons: some View {
        HStack {
            Spacer()
            Button("Later") { vm.dismiss() }
                .disabled(vm.isDownloading || vm.isInstalling)
            Button("Update Now") {
                Task { await vm.downloadAndInstall() }
            }
            .disabled(vm.isDownloading || vm.isInstalling)
            .keyboardShortcut(.defaultAction)
        }
    }
}
