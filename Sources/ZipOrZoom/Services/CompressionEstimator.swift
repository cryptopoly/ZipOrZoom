import Foundation
import Compression

enum CompressionEstimator {
    /// Returns a rough estimated compressed size in bytes, or nil if estimation fails.
    static func estimate(urls: [URL], format: ArchiveFormat, level: Int) async -> Int64? {
        guard !urls.isEmpty else { return nil }

        // Sum raw sizes
        var totalRaw: Int64 = 0
        for url in urls {
            totalRaw += recursiveSize(url)
        }
        guard totalRaw > 0 else { return nil }

        // For 7z and RAR, use a CLI dry-run sample on first 5MB of data
        if format == .sevenZip, let toolURL = ProcessRunner.findTool("7zz") ?? ProcessRunner.findTool("7z") {
            return await sevenZipEstimate(urls: urls, toolURL: toolURL, level: level, totalRaw: totalRaw)
        }

        // For ZIP and other formats, use in-memory zlib compression on a sample
        return inMemoryEstimate(urls: urls, level: level, totalRaw: totalRaw)
    }

    // MARK: - 7z dry-run estimate

    private static func sevenZipEstimate(urls: [URL], toolURL: URL, level: Int, totalRaw: Int64) async -> Int64? {
        // Create a temp archive to /dev/null equivalent — use a temp file, then delete
        let tmpOut = FileManager.default.temporaryDirectory
            .appendingPathComponent("ziporzoom_estimate_\(UUID().uuidString).7z")
        defer { try? FileManager.default.removeItem(at: tmpOut) }

        // Sample up to 5 files to keep estimation fast
        let sample = Array(urls.prefix(5))
        let args = ["-a", "-t7z", "-mx=\(level)", "-bd", tmpOut.path] + sample.map { $0.path }
        if let result = try? await ProcessRunner.run(executableURL: toolURL, arguments: args),
           let attrs = try? FileManager.default.attributesOfItem(atPath: tmpOut.path),
           let sampleSize = attrs[.size] as? Int64,
           sampleSize > 0 {
            // Extrapolate from sample
            let sampleRaw = sample.reduce(Int64(0)) { $0 + recursiveSize($1) }
            guard sampleRaw > 0 else { return nil }
            let ratio = Double(sampleSize) / Double(sampleRaw)
            let _ = result
            return Int64(Double(totalRaw) * ratio)
        }
        return inMemoryEstimate(urls: urls, level: level, totalRaw: totalRaw)
    }

    // MARK: - In-memory zlib sample estimate

    private static func inMemoryEstimate(urls: [URL], level: Int, totalRaw: Int64) -> Int64? {
        // Sample first 256 KB of data across files
        var sampleData = Data()
        let sampleLimit = 256 * 1024
        for url in urls {
            guard sampleData.count < sampleLimit else { break }
            if let handle = try? FileHandle(forReadingFrom: url) {
                sampleData.append(handle.readData(ofLength: sampleLimit - sampleData.count))
                handle.closeFile()
            }
        }
        guard !sampleData.isEmpty else { return nil }

        let srcSize = sampleData.count
        var dst = [UInt8](repeating: 0, count: srcSize + 1024)
        let compressedSize = sampleData.withUnsafeBytes { srcPtr in
            compression_encode_buffer(
                &dst, dst.count,
                srcPtr.baseAddress!.assumingMemoryBound(to: UInt8.self),
                srcSize,
                nil,
                COMPRESSION_ZLIB
            )
        }
        guard compressedSize > 0 else { return nil }

        let ratio = Double(compressedSize) / Double(srcSize)

        // Level adjustment heuristic: higher levels compress ~15% more than level 5
        let levelAdjustment = 1.0 - (Double(level) - 5.0) * 0.015
        let adjusted = ratio * max(0.5, levelAdjustment)

        return Int64(Double(totalRaw) * adjusted)
    }

    // MARK: - Recursive size

    static func recursiveSize(_ url: URL) -> Int64 {
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir) else { return 0 }
        if !isDir.boolValue {
            return (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int64) ?? 0
        }
        guard let children = try? FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: [.fileSizeKey, .isDirectoryKey]) else { return 0 }
        return children.reduce(0) { $0 + recursiveSize($1) }
    }

    static func formatSize(_ bytes: Int64) -> String {
        if bytes < 1024 { return "\(bytes) B" }
        if bytes < 1_048_576 { return "\(bytes / 1024) KB" }
        if bytes < 1_073_741_824 { return String(format: "%.1f MB", Double(bytes) / 1_048_576) }
        return String(format: "%.1f GB", Double(bytes) / 1_073_741_824)
    }
}
