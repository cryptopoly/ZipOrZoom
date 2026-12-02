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
        args.append(passwordSwitch(password))
        args += ["--", archiveURL.path]

        let result = try await ProcessRunner.run(executableURL: tool, arguments: args)

        try checkPasswordErrors(result, password: password)
        guard result.succeeded else {
            throw ArchiveError.listingFailed(result.stderr)
        }

        return parseTechnicalListing(result.stdout)
    }

    /// Always pass -p so 7zz never prompts; an empty -p with an encrypted
    /// archive yields "Wrong password", which we report as passwordRequired.
    private static func passwordSwitch(_ password: String?) -> String {
        "-p\(password ?? "")"
    }

    private static func checkPasswordErrors(_ result: ProcessResult, password: String?) throws {
        let output = result.stdout + result.stderr
        guard output.contains("Wrong password") || output.contains("Cannot open encrypted") else { return }
        throw password == nil ? ArchiveError.passwordRequired : ArchiveError.incorrectPassword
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
        // Entries start after the "----------" line; the block before it
        // describes the archive itself (its Path is the archive's own path).
        var items: [ArchiveItem] = []
        guard let separator = output.range(of: "\n----------\n") else { return [] }
        let blocks = output[separator.upperBound...].components(separatedBy: "\n\n")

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
                if line.hasPrefix("Path = ") {
                    path = String(line.dropFirst(7))  // untrimmed: names may start or end with spaces
                } else if trimmed.hasPrefix("Folder = ") {
                    isDir = isDir || trimmed.hasSuffix("+")
                } else if trimmed.hasPrefix("Attributes = ") {
                    isDir = isDir || trimmed.dropFirst(13).hasPrefix("D")
                } else if trimmed.hasPrefix("Size = ") {
                    size = Int64(trimmed.dropFirst(7)) ?? 0
                } else if trimmed.hasPrefix("Packed Size = ") {
                    compressedSize = Int64(trimmed.dropFirst(14)) ?? 0
                } else if trimmed.hasPrefix("CRC = ") {
                    crc = String(trimmed.dropFirst(6))
                } else if trimmed.hasPrefix("Method = ") {
                    method = String(trimmed.dropFirst(9))
                } else if trimmed.hasPrefix("Modified = ") {
                    let dateStr = String(trimmed.dropFirst(11).prefix(19))  // drop fractional seconds
                    let formatter = DateFormatter()
                    formatter.locale = Locale(identifier: "en_US_POSIX")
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

        var args = ["x", "-spd"]  // extract with full paths; names are literal, not wildcards
        if options.overwriteExisting { args.append("-aoa") }  // overwrite all
        args.append(passwordSwitch(options.password))
        args.append("-o\(options.destinationURL.path)")
        args += ["--", archiveURL.path]

        if let selected = options.selectedPaths {
            args += selected
        }

        try FileManager.default.createDirectory(at: options.destinationURL, withIntermediateDirectories: true)

        let result = try await ProcessRunner.run(executableURL: tool, arguments: args)
        try checkPasswordErrors(result, password: options.password)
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

        args.append("-spd")  // source names are literal, not wildcards
        args += ["--", archiveURL.path]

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
        // One file per run: 7zz prints only base names and silently skips
        // unreadable files, so batching cannot attribute hashes reliably.
        var results: [FileHashResult] = []
        for url in urls {
            let result = try await ProcessRunner.run(
                executableURL: tool,
                arguments: ["h", algorithm.sevenZipFlag, "--", url.path]
            )
            guard result.succeeded || result.exitCode == 1 else {
                throw ArchiveError.checksumFailed(result.stderr + result.stdout)
            }
            if let hash = parseHashOutput(result.stdout) {
                results.append(FileHashResult(fileURL: url, algorithm: algorithm, hash: hash))
            }
        }
        return results
    }

    /// Returns the hash from the first row of the per-file table:
    ///   CRC32             Size  Name
    ///   -------- -------------  ------------
    ///   ED6F7A7A             3  a.txt
    private static func parseHashOutput(_ output: String) -> String? {
        let lines = output.components(separatedBy: "\n")
        guard let separator = lines.firstIndex(where: { $0.hasPrefix("--------") }),
              separator + 1 < lines.count else { return nil }
        let row = lines[separator + 1]
        guard !row.hasPrefix("--------"),
              let hash = row.split(whereSeparator: \.isWhitespace).first else { return nil }
        return String(hash)
    }

    // MARK: - Test

    static func testArchive(at url: URL, password: String? = nil) async throws -> (success: Bool, output: String) {
        guard let tool = toolURL else {
            throw ArchiveError.toolNotFound("7zip")
        }

        var args = ["t"]
        args.append(passwordSwitch(password))
        args += ["--", url.path]

        let result = try await ProcessRunner.run(executableURL: tool, arguments: args)
        let output = result.stdout + result.stderr
        let success = result.succeeded && output.contains("Everything is Ok")
        return (success, output)
    }
}
