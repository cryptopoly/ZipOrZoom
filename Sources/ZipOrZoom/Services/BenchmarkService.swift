import Foundation

enum BenchmarkService {

    /// Generate compressible test data
    static func generateTestData(sizeBytes: Int) throws -> URL {
        let tempURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("ziporzoom_bench_\(UUID().uuidString).dat")

        let block = "The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs. "
        let blockData = Data(block.utf8)
        var data = Data(capacity: sizeBytes)
        while data.count < sizeBytes {
            data.append(blockData)
        }
        data = data.prefix(sizeBytes)
        try data.write(to: tempURL)
        return tempURL
    }

    /// Run a single benchmark
    static func runBenchmark(
        format: ArchiveFormat,
        compressionLevel: Int,
        dataSizeBytes: Int
    ) async throws -> BenchmarkResult {
        let testFile = try generateTestData(sizeBytes: dataSizeBytes)
        defer { try? FileManager.default.removeItem(at: testFile) }

        let ext = format.primaryExtension
        let archiveURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("ziporzoom_bench_\(UUID().uuidString).\(ext)")
        defer { try? FileManager.default.removeItem(at: archiveURL) }

        // Measure compression
        let compressStart = CFAbsoluteTimeGetCurrent()
        let options = CreateArchiveOptions(format: format, compressionLevel: compressionLevel)
        try await ArchiveService.createArchive(at: archiveURL, from: [testFile], options: options)
        let compressTime = CFAbsoluteTimeGetCurrent() - compressStart

        let attrs = try FileManager.default.attributesOfItem(atPath: archiveURL.path)
        let compressedSize = (attrs[.size] as? Int64) ?? 0

        // Measure decompression
        let extractDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("ziporzoom_bench_extract_\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: extractDir) }

        let decompressStart = CFAbsoluteTimeGetCurrent()
        try await ArchiveService.extract(
            url: archiveURL,
            options: ExtractOptions(destinationURL: extractDir)
        )
        let decompressTime = CFAbsoluteTimeGetCurrent() - decompressStart

        return BenchmarkResult(
            format: format,
            compressionLevel: compressionLevel,
            inputSizeBytes: Int64(dataSizeBytes),
            compressedSizeBytes: compressedSize,
            compressionTimeSeconds: compressTime,
            decompressionTimeSeconds: decompressTime
        )
    }

    /// Get CPU info
    static func cpuBrandString() -> String {
        var size: size_t = 0
        sysctlbyname("machdep.cpu.brand_string", nil, &size, nil, 0)
        var result = [CChar](repeating: 0, count: size)
        sysctlbyname("machdep.cpu.brand_string", &result, &size, nil, 0)
        return String(cString: result)
    }

    static func cpuCoreCount() -> Int {
        ProcessInfo.processInfo.processorCount
    }

    static func memoryGB() -> Int {
        Int(ProcessInfo.processInfo.physicalMemory / 1_073_741_824)
    }
}
