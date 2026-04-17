import SwiftUI

@MainActor
class BenchmarkViewModel: ObservableObject {
    @Published var results: [BenchmarkResult] = []
    @Published var isRunning: Bool = false
    @Published var currentTest: String = ""
    @Published var dataSizeMB: Double = 10
    @Published var selectedFormats: Set<ArchiveFormat> = [.zip, .tarGz, .tarBz2, .tarXz]
    @Published var testLevels: [Int] = [1, 5, 9]

    let cpuName: String
    let cpuCores: Int
    let memoryGB: Int

    init() {
        cpuName = BenchmarkService.cpuBrandString()
        cpuCores = BenchmarkService.cpuCoreCount()
        memoryGB = BenchmarkService.memoryGB()
    }

    func runBenchmark() async {
        isRunning = true
        results = []
        let sizeBytes = Int(dataSizeMB * 1_048_576)

        let sortedFormats = selectedFormats.sorted { $0.rawValue < $1.rawValue }

        for format in sortedFormats {
            for level in testLevels {
                currentTest = "\(format.displayName) level \(level)"
                do {
                    let result = try await BenchmarkService.runBenchmark(
                        format: format,
                        compressionLevel: level,
                        dataSizeBytes: sizeBytes
                    )
                    results.append(result)
                } catch {
                    // Skip failed benchmarks
                    continue
                }
            }
        }

        currentTest = ""
        isRunning = false
    }

    func clearResults() {
        results = []
    }
}
