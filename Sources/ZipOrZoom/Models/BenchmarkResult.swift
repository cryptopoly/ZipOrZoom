import Foundation

struct BenchmarkResult: Identifiable {
    let id = UUID()
    let format: ArchiveFormat
    let compressionLevel: Int
    let inputSizeBytes: Int64
    let compressedSizeBytes: Int64
    let compressionTimeSeconds: Double
    let decompressionTimeSeconds: Double

    var compressionSpeedMBps: Double {
        guard compressionTimeSeconds > 0 else { return 0 }
        return Double(inputSizeBytes) / (1_048_576.0 * compressionTimeSeconds)
    }

    var decompressionSpeedMBps: Double {
        guard decompressionTimeSeconds > 0 else { return 0 }
        return Double(inputSizeBytes) / (1_048_576.0 * decompressionTimeSeconds)
    }

    var ratio: Double {
        guard inputSizeBytes > 0 else { return 0 }
        return 1.0 - (Double(compressedSizeBytes) / Double(inputSizeBytes))
    }
}
