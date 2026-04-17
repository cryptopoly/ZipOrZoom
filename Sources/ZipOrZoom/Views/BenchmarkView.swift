import SwiftUI

struct BenchmarkView: View {
    @StateObject private var vm = BenchmarkViewModel()
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            // Header
            HStack {
                Image(systemName: "speedometer")
                    .font(.title)
                    .foregroundColor(.accentColor)
                VStack(alignment: .leading) {
                    Text("Compression Benchmark")
                        .font(.title2).bold()
                    Text("CPU: \(vm.cpuName)")
                        .font(.caption)
                        .foregroundColor(.secondary)
                    Text("Cores: \(vm.cpuCores) | RAM: \(vm.memoryGB) GB")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
                Spacer()
                Button("Close") { dismiss() }
                    .keyboardShortcut(.cancelAction)
            }

            Divider()

            // Settings
            HStack(spacing: 20) {
                HStack {
                    Text("Data size:")
                    TextField("", value: $vm.dataSizeMB, format: .number)
                        .textFieldStyle(.roundedBorder)
                        .frame(width: 60)
                    Text("MB")
                }

                Divider().frame(height: 20)

                HStack(spacing: 10) {
                    Text("Formats:")
                    ForEach([ArchiveFormat.zip, .tarGz, .tarBz2, .tarXz], id: \.self) { fmt in
                        Toggle(fmt.displayName, isOn: Binding(
                            get: { vm.selectedFormats.contains(fmt) },
                            set: { if $0 { vm.selectedFormats.insert(fmt) } else { vm.selectedFormats.remove(fmt) } }
                        ))
                        .toggleStyle(.checkbox)
                    }
                }
            }

            // Run / Status
            HStack {
                Button(vm.isRunning ? "Running..." : "Run Benchmark") {
                    Task { await vm.runBenchmark() }
                }
                .disabled(vm.isRunning || vm.selectedFormats.isEmpty)

                if !vm.results.isEmpty {
                    Button("Clear") { vm.clearResults() }
                        .disabled(vm.isRunning)
                }

                if vm.isRunning {
                    ProgressView()
                        .controlSize(.small)
                    Text(vm.currentTest)
                        .font(.caption)
                        .foregroundColor(.secondary)
                }

                Spacer()
            }

            // Results table
            if !vm.results.isEmpty {
                Table(vm.results) {
                    TableColumn("Format") { result in
                        Text(result.format.displayName)
                            .fontWeight(.medium)
                    }
                    .width(min: 60, ideal: 80)

                    TableColumn("Level") { result in
                        Text("\(result.compressionLevel)")
                            .monospacedDigit()
                    }
                    .width(min: 40, ideal: 50)

                    TableColumn("Ratio") { result in
                        Text(String(format: "%.1f%%", result.ratio * 100))
                            .monospacedDigit()
                    }
                    .width(min: 50, ideal: 60)

                    TableColumn("Compressed") { result in
                        Text(IconProvider.formatSize(result.compressedSizeBytes))
                            .monospacedDigit()
                    }
                    .width(min: 70, ideal: 90)

                    TableColumn("Compress Speed") { result in
                        Text(String(format: "%.1f MB/s", result.compressionSpeedMBps))
                            .monospacedDigit()
                    }
                    .width(min: 80, ideal: 110)

                    TableColumn("Decompress Speed") { result in
                        Text(String(format: "%.1f MB/s", result.decompressionSpeedMBps))
                            .monospacedDigit()
                    }
                    .width(min: 80, ideal: 120)
                }
                .tableStyle(.inset(alternatesRowBackgrounds: true))
            } else if !vm.isRunning {
                VStack {
                    Spacer()
                    Text("Run a benchmark to see results")
                        .foregroundColor(.secondary)
                    Spacer()
                }
                .frame(maxWidth: .infinity)
            }
        }
        .padding(20)
        .frame(minWidth: 650, minHeight: 400)
    }
}
