import SwiftUI

struct HealthDashboardView: View {
    @StateObject private var vm = HealthDashboardViewModel()

    var body: some View {
        VStack(spacing: 0) {
            // Toolbar
            HStack {
                Text("Archive Health Dashboard")
                    .font(.title2).bold()
                Spacer()
                Button { vm.addArchive() } label: {
                    Label("Add Archive", systemImage: "plus")
                }
                Button {
                    Task { await vm.checkAll() }
                } label: {
                    Label("Check All", systemImage: "arrow.clockwise")
                }
                .disabled(vm.isChecking || vm.entries.isEmpty)
            }
            .padding()

            Divider()

            if vm.entries.isEmpty {
                VStack(spacing: 12) {
                    Spacer()
                    Image(systemName: "shield.checkerboard").font(.system(size: 48)).foregroundColor(.secondary.opacity(0.4))
                    Text("No archives monitored").font(.title3).foregroundColor(.secondary)
                    Text("Click + to add archives to the health dashboard").font(.caption).foregroundColor(.secondary)
                    Button("Add Archive") { vm.addArchive() }
                    Spacer()
                }
            } else {
                List {
                    ForEach(vm.entries) { entry in
                        HStack(spacing: 12) {
                            statusIcon(entry.status)

                            VStack(alignment: .leading, spacing: 2) {
                                Text(entry.archiveName).fontWeight(.medium)
                                if let checked = entry.lastCheckedAt {
                                    Text("Last checked: \(checked, style: .relative) ago")
                                        .font(.caption).foregroundColor(.secondary)
                                } else {
                                    Text("Never checked").font(.caption).foregroundColor(.secondary)
                                }
                                if let next = entry.nextDueDate {
                                    Text("Next check: \(next, style: .date)")
                                        .font(.caption2).foregroundColor(.secondary)
                                }
                            }

                            Spacer()

                            Toggle("", isOn: Binding(
                                get: { entry.isEnabled },
                                set: { _ in vm.toggle(entry) }
                            ))
                            .labelsHidden()
                            .help("Enable/disable scheduled checks")

                            Button {
                                Task { await vm.check(entry) }
                            } label: {
                                Image(systemName: "arrow.clockwise")
                            }
                            .buttonStyle(.borderless)
                            .disabled(vm.isChecking)
                            .help("Check now")
                        }
                        .padding(.vertical, 4)
                        .contextMenu {
                            if entry.status == .failed {
                                Button("Repair Archive...") {
                                    vm.repairEntry(entry)
                                }
                                Button("Recompress Archive...") {
                                    vm.recompressEntry(entry)
                                }
                                Divider()
                            }
                            Button("Reveal in Finder") {
                                NSWorkspace.shared.activateFileViewerSelecting([entry.archiveURL])
                            }
                            Divider()
                            Button("Remove from Dashboard", role: .destructive) {
                                vm.removeEntry(entry)
                            }
                        }
                    }
                    .onDelete(perform: vm.delete)
                }
            }

            if vm.isChecking {
                Divider()
                HStack {
                    ProgressView().controlSize(.small)
                    Text("Checking archives…").font(.caption).foregroundColor(.secondary)
                }
                .padding(8)
            }
        }
        .frame(minWidth: 560, minHeight: 400)
    }

    @ViewBuilder
    private func statusIcon(_ status: HealthCheckEntry.HealthStatus) -> some View {
        switch status {
        case .ok:
            Image(systemName: "checkmark.shield.fill").foregroundColor(.green).font(.title2)
        case .failed:
            Image(systemName: "xmark.shield.fill").foregroundColor(.red).font(.title2)
        case .unchecked:
            Image(systemName: "shield").foregroundColor(.secondary).font(.title2)
        case .running:
            ProgressView().controlSize(.small)
        }
    }
}
