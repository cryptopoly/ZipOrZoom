import Foundation

/// Handles standalone .gz, .bz2, .xz, .zst, .br, .lz4 files (single-stream compressors)
enum StandaloneCompressorHandler {

    /// Returns the CLI tool name for a given format
    static func toolName(for format: ArchiveFormat) -> String? {
        switch format {
        case .gz: return "gzip"
        case .bz2: return "bzip2"
        case .xz: return "xz"
        case .zst, .tarZst: return "zstd"
        case .br, .tarBr: return "brotli"
        case .lz4, .tarLz4: return "lz4"
        default: return nil
        }
    }

    // MARK: - List contents (synthetic single entry)

    static func listContents(of archiveURL: URL, format: ArchiveFormat) -> [ArchiveItem] {
        let attrs = try? FileManager.default.attributesOfItem(atPath: archiveURL.path)
        let compressedSize = (attrs?[.size] as? Int64) ?? 0
        let decompressedName = decompressedFileName(from: archiveURL, format: format)

        return [ArchiveItem(
            path: decompressedName,
            name: decompressedName,
            isDirectory: false,
            size: 0, // unknown until decompressed
            compressedSize: compressedSize,
            modificationDate: attrs?[.modificationDate] as? Date,
            permissions: nil,
            crc: nil,
            compressionMethod: format.displayName
        )]
    }

    // MARK: - Decompress

    static func decompress(archiveURL: URL, format: ArchiveFormat, to destinationDir: URL) async throws {
        guard let name = toolName(for: format) else {
            throw ArchiveError.unsupportedFormat
        }
        guard let toolURL = ProcessRunner.findTool(name) else {
            throw ArchiveError.toolNotFound(name)
        }

        try FileManager.default.createDirectory(at: destinationDir, withIntermediateDirectories: true)

        let outputName = decompressedFileName(from: archiveURL, format: format)
        let outputURL = destinationDir.appendingPathComponent(outputName)

        // Each tool has slightly different decompress-to-stdout flags
        let args: [String]
        switch format {
        case .gz, .bz2, .xz:
            args = ["-d", "-c", archiveURL.path]
        case .zst:
            args = ["-d", "-c", archiveURL.path]
        case .br:
            args = ["-d", "-c", archiveURL.path]
        case .lz4:
            args = ["-d", "-c", archiveURL.path]
        default:
            throw ArchiveError.unsupportedFormat
        }

        let result = try await ProcessRunner.runRaw(executableURL: toolURL, arguments: args)
        guard result.succeeded else {
            throw ArchiveError.extractionFailed(result.stderr)
        }
        try result.stdoutData.write(to: outputURL)
    }

    // MARK: - Compress

    static func compress(fileURL: URL, format: ArchiveFormat, level: Int = 6) async throws -> URL {
        guard let name = toolName(for: format) else {
            throw ArchiveError.unsupportedFormat
        }
        guard let toolURL = ProcessRunner.findTool(name) else {
            throw ArchiveError.toolNotFound(name)
        }

        let ext = format.primaryExtension
        let outputURL = fileURL.appendingPathExtension(ext)

        // Each tool uses slightly different level flags
        let args: [String]
        switch format {
        case .gz, .bz2, .xz:
            args = ["-\(level)", "-c", fileURL.path]
        case .zst:
            args = ["-\(level)", "-c", fileURL.path]
        case .br:
            // brotli uses -q for quality level (0-11)
            let brotliLevel = min(11, level)
            args = ["-q", "\(brotliLevel)", "-c", fileURL.path]
        case .lz4:
            // lz4 uses -1 (fast) to -12 (high compression), or --best
            let lz4Level = max(1, min(12, level))
            args = ["-\(lz4Level)", "-c", fileURL.path]
        default:
            throw ArchiveError.unsupportedFormat
        }

        let result = try await ProcessRunner.runRaw(executableURL: toolURL, arguments: args)
        guard result.succeeded else {
            throw ArchiveError.creationFailed(result.stderr)
        }
        try result.stdoutData.write(to: outputURL)
        return outputURL
    }

    // MARK: - Test

    static func testArchive(at url: URL, format: ArchiveFormat) async throws -> (success: Bool, output: String) {
        guard let name = toolName(for: format) else {
            throw ArchiveError.unsupportedFormat
        }
        guard let toolURL = ProcessRunner.findTool(name) else {
            throw ArchiveError.toolNotFound(name)
        }

        let args: [String]
        switch format {
        case .gz, .bz2, .xz:
            args = ["-t", url.path]
        case .zst:
            args = ["-t", url.path]
        case .br:
            // brotli doesn't have a test flag; decompress to /dev/null
            args = ["-t", url.path]
        case .lz4:
            args = ["-t", url.path]
        default:
            throw ArchiveError.unsupportedFormat
        }

        let result = try await ProcessRunner.run(executableURL: toolURL, arguments: args)
        let output = result.stdout + result.stderr
        return (result.succeeded, output.isEmpty ? "OK" : output)
    }

    // MARK: - Helpers

    private static func decompressedFileName(from url: URL, format: ArchiveFormat) -> String {
        let name = url.lastPathComponent
        switch format {
        case .gz:
            if name.lowercased().hasSuffix(".gz") { return String(name.dropLast(3)) }
        case .bz2:
            if name.lowercased().hasSuffix(".bz2") { return String(name.dropLast(4)) }
        case .xz:
            if name.lowercased().hasSuffix(".xz") { return String(name.dropLast(3)) }
        case .zst:
            if name.lowercased().hasSuffix(".zst") { return String(name.dropLast(4)) }
        case .br:
            if name.lowercased().hasSuffix(".br") { return String(name.dropLast(3)) }
        case .lz4:
            if name.lowercased().hasSuffix(".lz4") { return String(name.dropLast(4)) }
        default: break
        }
        return name + ".out"
    }
}
