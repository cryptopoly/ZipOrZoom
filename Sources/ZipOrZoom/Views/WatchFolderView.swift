import SwiftUI

struct WatchFolderView: View {
    @StateObject private var vm = WatchFolderViewModel()

    var body: some View {
        VStack(spacing: 0) {
            // Toolbar
            HStack {
                Text("Watch Folders")
                    .font(.title2).bold()
                Spacer()
                Button {
                    vm.showAddRuleSheet = true
                } label: {
                    Label("Add Rule", systemImage: "plus")
                }
            }
            .padding()

            Divider()

            if vm.rules.isEmpty {
                VStack(spacing: 12) {
                    Spacer()
                    Image(systemName: "folder.badge.gearshape")
                        .font(.system(size: 48)).foregroundColor(.secondary.opacity(0.4))
                    Text("No watch rules").font(.title3).foregroundColor(.secondary)
                    Text("Add a folder to automatically archive whenever its contents change.")
                        .font(.caption).foregroundColor(.secondary).multilineTextAlignment(.center)
                    Button("Add Rule") { vm.showAddRuleSheet = true }
                    Spacer()
                }
                .padding()
            } else {
                List {
                    Section("Rules") {
                        ForEach(vm.rules) { rule in
                            HStack(spacing: 10) {
                                Image(systemName: "folder.fill")
                                    .foregroundColor(rule.isEnabled ? .blue : .secondary)

                                VStack(alignment: .leading, spacing: 2) {
                                    Text(rule.folderName).fontWeight(.medium)
                                    Text(rule.folderURL.path)
                                        .font(.caption).foregroundColor(.secondary)
                                        .lineLimit(1).truncationMode(.middle)
                                    Text("→ \(rule.outputFormat.displayName) at level \(rule.compressionLevel)")
                                        .font(.caption2).foregroundColor(.secondary)
                                }

                                Spacer()

                                Toggle("", isOn: Binding(
                                    get: { rule.isEnabled },
                                    set: { _ in vm.toggle(rule) }
                                ))
                                .labelsHidden()
                                .help("Enable/disable this watch rule")
                            }
                            .padding(.vertical, 4)
                        }
                        .onDelete(perform: vm.delete)
                    }

                    if !vm.recentActivity.isEmpty {
                        Section("Recent Activity") {
                            ForEach(vm.recentActivity.prefix(10)) { activity in
                                activityRow(activity)
                            }
                        }
                    }
                }
            }
        }
        .frame(minWidth: 520, minHeight: 400)
        .sheet(isPresented: $vm.showAddRuleSheet) {
            AddWatchRuleView { rule in
                vm.addRule(rule)
                vm.showAddRuleSheet = false
            }
        }
        .onReceive(vm.service.objectWillChange) { vm.objectWillChange.send() }
    }

    @ViewBuilder
    private func activityRow(_ activity: WatchActivity) -> some View {
        HStack(spacing: 8) {
            switch activity.status {
            case .running:
                ProgressView().controlSize(.mini)
            case .success:
                Image(systemName: "checkmark.circle.fill").foregroundColor(.green).font(.caption)
            case .failure:
                Image(systemName: "xmark.circle.fill").foregroundColor(.red).font(.caption)
            }

            VStack(alignment: .leading, spacing: 1) {
                Text(activity.folderName).font(.caption).fontWeight(.medium)
                Text(activity.status.label).font(.caption2).foregroundColor(.secondary)
            }

            Spacer()

            Text(activity.timestamp, style: .relative)
                .font(.caption2).foregroundColor(.secondary)
        }
        .padding(.vertical, 2)
    }
}
