import Foundation

enum SevenZipHandler {

    private static var toolURL: URL? {
        ProcessRunner.findTool("7zz") ?? ProcessRunner.findTool("7z")
    }

    // MARK: - List contents

    static func listContents(of archiveURL: URL, password: String? = nil) async throws -> [ArchiveItem] {
        guard let tool = toolURL else {
            throw ArchiveError.toolNotFound("7zip")
        }

        var args = ["l", "-slt"]  // list with technical format (one field per line)
        if let pw = password { args.append("-p\(pw)") }
        args.append(archiveURL.path)

        let result = try await ProcessRunner.run(executableURL: tool, arguments: args)

        if result.stderr.contains("Wrong password") || result.stdout.contains("Wrong password") {
            throw ArchiveError.incorrectPassword
        }
        if result.stderr.contains("Cannot open encrypted") {
            throw ArchiveError.passwordRequired
        }
        guard result.succeeded else {
            throw ArchiveError.listingFailed(result.stderr)
        }

        return parseTechnicalListing(result.stdout)
    }

    private static func parseTechnicalListing(_ output: String) -> [ArchiveItem] {
        // 7z l -slt outputs blocks separated by blank lines, each block has:
        // Path = path/to/file
        // Folder = +/-
        // Size = 12345
        // Packed Size = 6789
        // Modified = 2024-01-15 10:30:00
        // CRC = ABCDEF12
        // Method = LZMA2:24
        var items: [ArchiveItem] = []
        let blocks = output.components(separatedBy: "\n\n")

        for block in blocks {
            var path: String?
            var isDir = false
            var size: Int64 = 0
            var compressedSize: Int64 = 0
            var crc: String?
            var method: String?
            var date: Date?

            for line in block.components(separatedBy: "\n") {
                let trimmed = line.trimmingCharacters(in: .whitespaces)
                if trimmed.hasPrefix("Path = ") {
                    path = String(trimmed.dropFirst(7))
                } else if trimmed.hasPrefix("Folder = ") {
                    isDir = trimmed.hasSuffix("+")
                } else if trimmed.hasPrefix("Size = ") {
                    size = Int64(trimmed.dropFirst(7)) ?? 0
                } else if trimmed.hasPrefix("Packed Size = ") {
                    compressedSize = Int64(trimmed.dropFirst(14)) ?? 0
                } else if trimmed.hasPrefix("CRC = ") {
                    crc = String(trimmed.dropFirst(6))
                } else if trimmed.hasPrefix("Method = ") {
                    method = String(trimmed.dropFirst(9))
                } else if trimmed.hasPrefix("Modified = ") {
                    let dateStr = String(trimmed.dropFirst(11))
                    let formatter = DateFormatter()
                    formatter.dateFormat = "yyyy-MM-dd HH:mm:ss"
                    date = formatter.date(from: dateStr)
                }
            }

            guard let itemPath = path, !itemPath.isEmpty else { continue }

            let name: String
            let displayPath: String
            if isDir {
                displayPath = itemPath.hasSuffix("/") ? itemPath : itemPath + "/"
                name = itemPath.components(separatedBy: "/").last(where: { !$0.isEmpty }) ?? itemPath
            } else {
                displayPath = itemPath
                name = itemPath.components(separatedBy: "/").last ?? itemPath
            }

            items.append(ArchiveItem(
                path: displayPath,
                name: name,
                isDirectory: isDir,
                size: size,
                compressedSize: compressedSize,
                modificationDate: date,
                permissions: nil,
                crc: crc,
                compressionMethod: method ?? "LZMA2"
            ))
        }
        return items
    }

    // MARK: - Extract

    static func extract(archiveURL: URL, options: ExtractOptions) async throws {
        guard let tool = toolURL else {
            throw ArchiveError.toolNotFound("7zip")
        }

        var args = ["x"]  // extract with full paths
        if options.overwriteExisting { args.append("-aoa") }  // overwrite all
        if let pw = options.password { args.append("-p\(pw)") }
        args.append("-o\(options.destinationURL.path)")
        args.append(archiveURL.path)

        if let selected = options.selectedPaths {
            args += selected
        }

        try FileManager.default.createDirectory(at: options.destinationURL, withIntermediateDirectories: true)

        let result = try await ProcessRunner.run(executableURL: tool, arguments: args)
        if result.stderr.contains("Wrong password") {
            throw ArchiveError.incorrectPassword
        }
        guard result.succeeded else {
            throw ArchiveError.extractionFailed(result.stderr + result.stdout)
        }
    }

    // MARK: - Create

    static func createArchive(at archiveURL: URL, from sources: [URL], options: CreateArchiveOptions) async throws {
        guard let tool = toolURL else {
            throw ArchiveError.toolNotFound("7zip")
        }

        // Feature 10: Update mode
        var args: [String]
        switch options.updateMode {
        case .add:         args = ["a"]
        case .update:      args = ["u"]
        case .freshen:     args = ["u", "-uf"]
        case .synchronize: args = ["u", "-us"]
        }

        // Compression level: 7z uses -mx=0 (store) through -mx=9 (ultra)
        args.append("-mx=\(options.compressionLevel)")

        // Password + encryption
        if let pw = options.password {
            args.append("-p\(pw)")
            args.append("-mhe=on")  // encrypt headers
        }

        // Feature 2: Solid archive
        if options.solidArchive {
            args.append("-ms=on")
        }

        // Feature 6: Compression method selection
        if let method = options.sevenZipMethod {
            args.append(method.cliFlag)
        }

        // Feature 7: Dictionary size
        if let dict = options.dictionarySize {
            args.append(dict.cliFlag)
        }

        // Feature 7: Word size
        if let fb = options.wordSize {
            args.append("-mfb=\(fb)")
        }

        // Feature 8: Thread count (nil = auto)
        if let threads = options.threadCount {
            args.append("-mmt=\(threads)")
        }

        args.append(archiveURL.path)

        // Add source files
        let parentDir = sources[0].deletingLastPathComponent()
        let sourceNames = sources.map { $0.lastPathComponent }
        args += sourceNames

        let result = try await ProcessRunner.run(
            executableURL: tool,
            arguments: args,
            currentDirectoryURL: parentDir
        )
        guard result.succeeded else {
            throw ArchiveError.creationFailed(result.stderr + result.stdout)
        }
    }

    // MARK: - Hash / Checksum (Feature 9)

    static func computeHash(for urls: [URL], algorithm: HashAlgorithm) async throws -> [FileHashResult] {
        guard let tool = toolURL else {
            throw ArchiveError.toolNotFound("7zip")
        }
        var args = ["h", algorithm.sevenZipFlag]
        args += urls.map { $0.path }

        let result = try await ProcessRunner.run(executableURL: tool, arguments: args)
        guard result.succeeded || result.exitCode == 1 else {
            throw ArchiveError.checksumFailed(result.stderr + result.stdout)
        }
        return parseHashOutput(result.stdout, urls: urls, algorithm: algorithm)
    }

    private static func parseHashOutput(_ output: String, urls: [URL], algorithm: HashAlgorithm) -> [FileHashResult] {
        var results: [FileHashResult] = []
        let lines = output.components(separatedBy: "\n")
        for line in lines {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            // 7z hash output lines look like: "CRC32  for data:              AABBCCDD  filename"
            // or "SHA256 for data:  <hash>  filename"
            let prefix = algorithm.rawValue
            guard trimmed.uppercased().hasPrefix(prefix) else { continue }
            let parts = trimmed.split(omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)
            // parts: [algorithm, "for", "data:", hash, filename...]
            guard parts.count >= 4 else { continue }
            let hash = parts[3]
            let nameParts = parts.dropFirst(4)
            let fileName = nameParts.joined(separator: " ")
            if let url = urls.first(where: { $0.lastPathComponent == fileName || $0.path.hasSuffix(fileName) }) {
                results.append(FileHashResult(fileURL: url, algorithm: algorithm, hash: hash))
            }
        }
        return results
    }

    // MARK: - Test

    static func testArchive(at url: URL, password: String? = nil) async throws -> (success: Bool, output: String) {
        guard let tool = toolURL else {
            throw ArchiveError.toolNotFound("7zip")
        }

        var args = ["t"]
        if let pw = password { args.append("-p\(pw)") }
        args.append(url.path)

        let result = try await ProcessRunner.run(executableURL: tool, arguments: args)
        let output = result.stdout + result.stderr
        let success = result.succeeded && output.contains("Everything is Ok")
        return (success, output)
    }
}
