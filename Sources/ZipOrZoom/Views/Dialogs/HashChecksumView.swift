import SwiftUI

struct HashChecksumView: View {
    @StateObject private var vm = HashChecksumViewModel()
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Hash / Checksum")
                .font(.title2).bold()

            // Algorithm selection
            GroupBox("Algorithms") {
                HStack(spacing: 16) {
                    ForEach(HashAlgorithm.allCases) { algo in
                        Toggle(algo.displayName, isOn: Binding(
                            get: { vm.selectedAlgorithms.contains(algo) },
                            set: { _ in vm.toggleAlgorithm(algo) }
                        ))
                        .toggleStyle(.checkbox)
                    }
                }
                .padding(4)
            }

            // File list
            GroupBox("Files") {
                VStack(spacing: 4) {
                    List {
                        ForEach(vm.fileURLs, id: \.self) { url in
                            HStack {
                                Image(systemName: "doc")
                                    .foregroundColor(.secondary)
                                Text(url.lastPathComponent)
                                    .lineLimit(1)
                                Spacer()
                                Text(url.deletingLastPathComponent().lastPathComponent)
                                    .font(.caption)
                                    .foregroundColor(.secondary)
                            }
                        }
                        .onDelete(perform: vm.removeFile)
                    }
                    .frame(minHeight: 80, maxHeight: 160)

                    HStack {
                        Button("Add Files...") { vm.addFiles() }
                        Button("Clear All") { vm.clearAll() }
                            .disabled(vm.fileURLs.isEmpty)
                        Spacer()
                        Text("\(vm.fileURLs.count) file(s)")
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                }
                .padding(4)
            }

            // Results
            if !vm.results.isEmpty {
                GroupBox("Results") {
                    VStack(spacing: 0) {
                        // Header
                        HStack {
                            Text("Algorithm").bold().frame(width: 80, alignment: .leading)
                            Text("File").bold().frame(maxWidth: .infinity, alignment: .leading)
                            Text("Hash").bold().frame(maxWidth: .infinity, alignment: .leading)
                            Text("").frame(width: 28)
                        }
                        .font(.caption)
                        .foregroundColor(.secondary)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)

                        Divider()

                        List(vm.results) { result in
                            HStack {
                                Text(result.algorithm.displayName)
                                    .font(.system(.caption, design: .monospaced))
                                    .frame(width: 80, alignment: .leading)
                                Text(result.fileName)
                                    .lineLimit(1)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                Text(result.hash)
                                    .font(.system(.caption2, design: .monospaced))
                                    .lineLimit(1)
                                    .truncationMode(.middle)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                Button {
                                    vm.copyHash(result)
                                } label: {
                                    Image(systemName: "doc.on.doc")
                                }
                                .buttonStyle(.borderless)
                                .help("Copy hash")
                                .frame(width: 28)
                            }
                        }
                        .frame(minHeight: 80, maxHeight: 200)
                    }
                    .padding(4)
                }

                HStack {
                    Button("Copy All") { vm.copyAllResults() }
                    Spacer()
                }
            }

            // Status / progress
            HStack {
                if vm.isRunning {
                    ProgressView().controlSize(.small)
                }
                Text(vm.statusMessage)
                    .font(.caption)
                    .foregroundColor(.secondary)
            }

            if let error = vm.errorMessage {
                Text(error)
                    .foregroundColor(.red)
                    .font(.caption)
            }

            // Buttons
            HStack {
                Spacer()
                Button("Close") { dismiss() }
                Button("Compute") {
                    Task { await vm.computeHashes() }
                }
                .disabled(!vm.canCompute || vm.isRunning)
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(minWidth: 620, minHeight: 400)
    }
}
