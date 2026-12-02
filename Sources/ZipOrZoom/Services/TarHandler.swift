import Foundation

enum TarHandler {
    private static let tarURL = URL(fileURLWithPath: "/usr/bin/tar")

    private static func compressionFlag(for format: ArchiveFormat) -> String? {
        switch format {
        case .tarGz: return "-z"
        case .tarBz2: return "-j"
        case .tarXz: return "-J"
        case .tar: return nil
        default: return nil
        }
    }

    /// For formats not natively supported by bsdtar, we use --use-compress-program.
    /// bsdtar runs the program as given, so it must include the decompress flag.
    private static func externalCompressor(for format: ArchiveFormat) -> String? {
        switch format {
        case .tarZst:
            return ProcessRunner.findTool("zstd").map { "\($0.path) -d" }
        case .tarBr:
            return ProcessRunner.findTool("brotli").map { "\($0.path) -d" }
        case .tarLz4:
            return ProcessRunner.findTool("lz4").map { "\($0.path) -d" }
        default:
            return nil
        }
    }

    /// Whether this format requires an external compressor pipe
    private static func needsExternalCompressor(_ format: ArchiveFormat) -> Bool {
        switch format {
        case .tarZst, .tarBr, .tarLz4: return true
        default: return false
        }
    }

    // MARK: - List contents

    static func listContents(of archiveURL: URL, format: ArchiveFormat) async throws -> [ArchiveItem] {
        var args: [String] = []

        if needsExternalCompressor(format) {
            guard let compressor = externalCompressor(for: format) else {
                let name = StandaloneCompressorHandler.toolName(for: format) ?? "compressor"
                throw ArchiveError.toolNotFound(name)
            }
            args = ["--use-compress-program", compressor, "-t", "-v", "-f", archiveURL.path]
        } else {
            args = ["-t", "-v", "-f", archiveURL.path]
            if let flag = compressionFlag(for: format) {
                args.insert(flag, at: 0)
            }
        }

        let result = try await ProcessRunner.run(executableURL: tarURL, arguments: args)
        guard result.succeeded else {
            throw ArchiveError.listingFailed(result.stderr)
        }

        return parseTarVerbose(result.stdout)
    }

    private static func parseTarVerbose(_ output: String) -> [ArchiveItem] {
        var items: [ArchiveItem] = []

        for line in output.components(separatedBy: "\n") {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            guard !trimmed.isEmpty else { continue }

            let parts = trimmed.split(maxSplits: 8, omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)
            guard parts.count >= 9 else { continue }

            let permissions = parts[0]
            let isDir = permissions.hasPrefix("d")
            let size = Int64(parts[4]) ?? 0
            let monthStr = parts[5]
            let dayStr = parts[6]
            let timeOrYear = parts[7]
            let path = parts[8]

            let cleanPath = path.hasPrefix("./") ? String(path.dropFirst(2)) : path
            guard !cleanPath.isEmpty else { continue }

            let name: String
            if isDir || cleanPath.hasSuffix("/") {
                let stripped = cleanPath.hasSuffix("/") ? String(cleanPath.dropLast()) : cleanPath
                name = stripped.components(separatedBy: "/").last ?? cleanPath
            } else {
                name = cleanPath.components(separatedBy: "/").last ?? cleanPath
            }

            items.append(ArchiveItem(
                path: cleanPath,
                name: name,
                isDirectory: isDir || cleanPath.hasSuffix("/"),
                size: size,
                compressedSize: 0,
                modificationDate: parseTarDate(month: monthStr, day: dayStr, timeOrYear: timeOrYear),
                permissions: String(permissions.dropFirst()),
                crc: nil,
                compressionMethod: nil
            ))
        }
        return items
    }

    private static func parseTarDate(month: String, day: String, timeOrYear: String) -> Date? {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        let currentYear = Calendar.current.component(.year, from: Date())

        if timeOrYear.contains(":") {
            formatter.dateFormat = "MMM d HH:mm yyyy"
            return formatter.date(from: "\(month) \(day) \(timeOrYear) \(currentYear)")
        } else {
            formatter.dateFormat = "MMM d yyyy"
            return formatter.date(from: "\(month) \(day) \(timeOrYear)")
        }
    }

    // MARK: - Extract

    static func extract(archiveURL: URL, format: ArchiveFormat, options: ExtractOptions) async throws {
        try FileManager.default.createDirectory(at: options.destinationURL, withIntermediateDirectories: true)

        var args: [String]

        if needsExternalCompressor(format) {
            guard let compressor = externalCompressor(for: format) else {
                let name = StandaloneCompressorHandler.toolName(for: format) ?? "compressor"
                throw ArchiveError.toolNotFound(name)
            }
            args = ["--use-compress-program", compressor, "-x", "-f", archiveURL.path, "-C", options.destinationURL.path]
        } else {
            args = ["-x", "-f", archiveURL.path, "-C", options.destinationURL.path]
            if let flag = compressionFlag(for: format) {
                args.insert(flag, at: 0)
            }
        }

        if options.preservePermissions { args.append("-p") }
        if let selected = options.selectedPaths {
            args += ["--"] + selected
        }

        let result = try await ProcessRunner.run(executableURL: tarURL, arguments: args)
        guard result.succeeded else {
            throw ArchiveError.extractionFailed(result.stderr)
        }
    }

    // MARK: - Create

    static func createArchive(at archiveURL: URL, from sources: [URL], format: ArchiveFormat, compressionLevel: Int = 6) async throws {
        let (parentDir, sourceNames) = SourcePaths.relativeToCommonParent(sources)

        // For external compressors or custom compression levels, create plain tar then compress
        if needsExternalCompressor(format) || (format != .tar && compressionLevel != 6) {
            let tempTar = FileManager.default.temporaryDirectory
                .appendingPathComponent(UUID().uuidString + ".tar")
            defer { try? FileManager.default.removeItem(at: tempTar) }

            var tarArgs = ["-c", "-f", tempTar.path]
            tarArgs += ["-C", parentDir.path, "--"]
            tarArgs += sourceNames

            let tarResult = try await ProcessRunner.run(executableURL: tarURL, arguments: tarArgs)
            guard tarResult.succeeded else {
                throw ArchiveError.creationFailed(tarResult.stderr)
            }

            try await compressTarFile(tempTar, to: archiveURL, format: format, level: compressionLevel)
        } else {
            var args = ["-c", "-f", archiveURL.path]
            if let flag = compressionFlag(for: format) {
                args.insert(flag, at: 0)
            }
            args += ["-C", parentDir.path, "--"]
            args += sourceNames

            let result = try await ProcessRunner.run(executableURL: tarURL, arguments: args)
            guard result.succeeded else {
                throw ArchiveError.creationFailed(result.stderr)
            }
        }
    }

    private static func compressTarFile(_ tarFile: URL, to output: URL, format: ArchiveFormat, level: Int) async throws {
        guard let toolName = StandaloneCompressorHandler.toolName(for: format) else {
            // Fall back to built-in compressors
            let builtinName: String
            switch format {
            case .tarGz: builtinName = "gzip"
            case .tarBz2: builtinName = "bzip2"
            case .tarXz: builtinName = "xz"
            default: return
            }
            guard let toolURL = ProcessRunner.findTool(builtinName) else {
                throw ArchiveError.toolNotFound(builtinName)
            }
            let result = try await ProcessRunner.runToFile(
                executableURL: toolURL,
                arguments: ["-\(level)", "-c", tarFile.path],
                outputURL: output
            )
            guard result.succeeded else {
                throw ArchiveError.creationFailed(result.stderr)
            }
            return
        }

        guard let toolURL = ProcessRunner.findTool(toolName) else {
            throw ArchiveError.toolNotFound(toolName)
        }

        let args: [String]
        switch format {
        case .tarBr:
            let brotliLevel = min(11, level)
            args = ["-q", "\(brotliLevel)", "-c", tarFile.path]
        case .tarLz4:
            let lz4Level = max(1, min(12, level))
            args = ["-\(lz4Level)", "-c", tarFile.path]
        default:
            args = ["-\(level)", "-c", tarFile.path]
        }

        let result = try await ProcessRunner.runToFile(executableURL: toolURL, arguments: args, outputURL: output)
        guard result.succeeded else {
            throw ArchiveError.creationFailed(result.stderr)
        }
    }

    // MARK: - Test

    static func testArchive(at url: URL, format: ArchiveFormat) async throws -> (success: Bool, output: String) {
        var args: [String]

        if needsExternalCompressor(format) {
            guard let compressor = externalCompressor(for: format) else {
                let name = StandaloneCompressorHandler.toolName(for: format) ?? "compressor"
                throw ArchiveError.toolNotFound(name)
            }
            args = ["--use-compress-program", compressor, "-t", "-f", url.path]
        } else {
            args = ["-t", "-f", url.path]
            if let flag = compressionFlag(for: format) {
                args.insert(flag, at: 0)
            }
        }

        let result = try await ProcessRunner.run(executableURL: tarURL, arguments: args)
        return (result.succeeded, result.stdout + result.stderr)
    }
}
