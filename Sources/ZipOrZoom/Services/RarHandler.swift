import Foundation

enum RarHandler {
    // MARK: - Tool discovery

    /// Try bsdtar first (macOS built-in, has libarchive RAR support), then unrar
    private static var extractionTool: (url: URL, type: RarTool)? {
        // bsdtar on macOS can read RAR via libarchive
        let bsdtar = URL(fileURLWithPath: "/usr/bin/tar")
        if FileManager.default.fileExists(atPath: bsdtar.path) {
            return (bsdtar, .bsdtar)
        }
        // Fall back to unrar if installed
        if let unrar = ProcessRunner.findTool("unrar") {
            return (unrar, .unrar)
        }
        return nil
    }

    /// Check if the proprietary `rar` CLI is installed (supports creation)
    static var rarToolURL: URL? {
        ProcessRunner.findTool("rar")
    }

    static var isRarCreationAvailable: Bool {
        rarToolURL != nil
    }

    /// Check if Homebrew is installed
    static var isHomebrewInstalled: Bool {
        ProcessRunner.findTool("brew") != nil
    }

    private enum RarTool {
        case bsdtar
        case unrar
    }

    // MARK: - Install RAR via Homebrew

    static func installRarTool() async throws -> String {
        guard let brew = ProcessRunner.findTool("brew") else {
            throw ArchiveError.toolNotFound("brew (Homebrew)")
        }
        let result = try await ProcessRunner.run(
            executableURL: brew,
            arguments: ["install", "rar"]
        )
        if result.succeeded {
            return "RAR tool installed successfully. Restart ZipOrZoom to enable RAR creation."
        } else {
            throw ArchiveError.creationFailed("Homebrew install failed: \(result.stderr)")
        }
    }

    // MARK: - Create RAR archive (requires `rar` CLI)

    static func createArchive(at archiveURL: URL, from sources: [URL], options: CreateArchiveOptions) async throws {
        guard let rarURL = rarToolURL else {
            throw ArchiveError.rarCreationNotSupported
        }

        // Feature 5: Update mode determines the RAR command
        var args: [String]
        switch options.updateMode {
        case .add:         args = ["a"]
        case .update:      args = ["u"]
        case .freshen:     args = ["f"]
        case .synchronize: args = ["a", "-as"]
        }

        // Compression level: rar uses -m0 (store) through -m5 (best)
        let rarLevel = min(5, max(0, options.compressionLevel * 5 / 9))
        args.append("-m\(rarLevel)")

        // Password + encryption
        if let pw = options.password {
            args.append("-hp\(pw)")  // -hp encrypts both files AND headers
        }

        // Feature 1: Recovery records (proactive damage protection)
        if let rr = options.recoveryRecordPercent {
            args.append("-rr\(rr)p")
        }

        // Feature 2: Solid archive (better compression for many similar files)
        if options.solidArchive {
            args.append("-s")
        }

        // Feature 3: Lock archive after creation (applied post-creation below)
        // Feature 4: Archive comment
        var commentFileURL: URL? = nil
        defer {
            if let url = commentFileURL {
                try? FileManager.default.removeItem(at: url)
            }
        }
        if let comment = options.archiveComment, !comment.isEmpty {
            let url = FileManager.default.temporaryDirectory
                .appendingPathComponent("ziporzoom_comment_\(UUID().uuidString).txt")
            try comment.write(to: url, atomically: true, encoding: .utf8)
            commentFileURL = url
            args.append("-z\(url.path)")
        }

        // Recurse into directories
        args.append("-r")

        // Overwrite existing
        args.append("-o+")

        args.append(archiveURL.path)

        // Add sources relative to their parent
        let parentDir = sources[0].deletingLastPathComponent()
        let sourceNames = sources.map { $0.lastPathComponent }
        args += sourceNames

        let result = try await ProcessRunner.run(
            executableURL: rarURL,
            arguments: args,
            currentDirectoryURL: parentDir
        )
        guard result.succeeded else {
            throw ArchiveError.creationFailed(result.stderr + result.stdout)
        }

        // Feature 3: Lock archive (irreversible — applied as a second pass)
        if options.lockArchive {
            try await lockArchive(at: archiveURL, rarURL: rarURL)
        }
    }

    // MARK: - Lock archive (Feature 3)

    static func lockArchive(at archiveURL: URL, rarURL: URL? = nil) async throws {
        guard let rar = rarURL ?? rarToolURL else {
            throw ArchiveError.rarCreationNotSupported
        }
        let result = try await ProcessRunner.run(
            executableURL: rar,
            arguments: ["k", archiveURL.path]
        )
        guard result.succeeded else {
            throw ArchiveError.lockFailed(result.stderr + result.stdout)
        }
    }

    // MARK: - Read archive comment (Feature 4)

    static func readComment(from archiveURL: URL) async -> String? {
        guard let rar = rarToolURL else { return nil }
        let result = try? await ProcessRunner.run(
            executableURL: rar,
            arguments: ["c", "-z-", archiveURL.path]
        )
        return result?.stdout.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    // MARK: - List contents

    static func listContents(of archiveURL: URL, password: String? = nil) async throws -> [ArchiveItem] {
        guard let tool = extractionTool else {
            throw ArchiveError.toolNotFound("unrar")
        }

        switch tool.type {
        case .bsdtar:
            return try await listWithBsdtar(archiveURL, tool: tool.url, password: password)
        case .unrar:
            return try await listWithUnrar(archiveURL, tool: tool.url, password: password)
        }
    }

    private static func listWithBsdtar(_ archiveURL: URL, tool: URL, password: String? = nil) async throws -> [ArchiveItem] {
        // bsdtar doesn't support password-protected RARs well; fall back to unrar if password is needed
        if password != nil, let unrar = ProcessRunner.findTool("unrar") {
            return try await listWithUnrar(archiveURL, tool: unrar, password: password)
        }

        let result = try await ProcessRunner.run(
            executableURL: tool,
            arguments: ["-t", "-v", "-f", archiveURL.path]
        )
        guard result.succeeded else {
            // If bsdtar can't handle this RAR, try unrar
            if let unrar = ProcessRunner.findTool("unrar") {
                return try await listWithUnrar(archiveURL, tool: unrar, password: password)
            }
            throw ArchiveError.listingFailed(result.stderr)
        }

        return parseBsdtarOutput(result.stdout)
    }

    private static func parseBsdtarOutput(_ output: String) -> [ArchiveItem] {
        var items: [ArchiveItem] = []
        for line in output.components(separatedBy: "\n") {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            guard !trimmed.isEmpty else { continue }

            let parts = trimmed.split(maxSplits: 8, omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)
            guard parts.count >= 9 else { continue }

            let permissions = parts[0]
            let isDir = permissions.hasPrefix("d")
            let size = Int64(parts[4]) ?? 0
            let path = parts[8]
            let cleanPath = path.hasPrefix("./") ? String(path.dropFirst(2)) : path
            guard !cleanPath.isEmpty else { continue }

            let name: String
            if cleanPath.hasSuffix("/") {
                name = String(cleanPath.dropLast()).components(separatedBy: "/").last ?? cleanPath
            } else {
                name = cleanPath.components(separatedBy: "/").last ?? cleanPath
            }

            items.append(ArchiveItem(
                path: cleanPath,
                name: name,
                isDirectory: isDir || cleanPath.hasSuffix("/"),
                size: size,
                compressedSize: 0,
                modificationDate: nil,
                permissions: String(permissions.dropFirst()),
                crc: nil,
                compressionMethod: "RAR"
            ))
        }
        return items
    }

    private static func listWithUnrar(_ archiveURL: URL, tool: URL, password: String? = nil) async throws -> [ArchiveItem] {
        var args = ["v"]
        if let pw = password {
            args.append("-p\(pw)")
        } else {
            args.append("-p-")  // Assume no password (don't prompt)
        }
        args.append(archiveURL.path)

        let result = try await ProcessRunner.run(
            executableURL: tool,
            arguments: args
        )
        guard result.succeeded else {
            if result.stderr.contains("password") || result.stdout.contains("password") {
                throw ArchiveError.passwordRequired
            }
            throw ArchiveError.listingFailed(result.stderr)
        }

        return parseUnrarVerbose(result.stdout)
    }

    private static func parseUnrarVerbose(_ output: String) -> [ArchiveItem] {
        // unrar v output has pairs of lines between separator lines:
        // Line 1:  " filename"
        // Line 2:  " size  packed  ratio  date  time  attr  crc  method  ver"
        let lines = output.components(separatedBy: "\n")
        var items: [ArchiveItem] = []
        var separatorCount = 0
        var i = 0

        while i < lines.count {
            let line = lines[i].trimmingCharacters(in: .init(charactersIn: " "))
            if line.hasPrefix("-------") {
                separatorCount += 1
                if separatorCount >= 2 { break }
                i += 1
                continue
            }
            guard separatorCount == 1 else { i += 1; continue }

            // File name line
            let path = lines[i].trimmingCharacters(in: .whitespaces)
            guard !path.isEmpty else { i += 1; continue }

            // Attributes line
            i += 1
            guard i < lines.count else { break }
            let attrLine = lines[i].trimmingCharacters(in: .whitespaces)
            let parts = attrLine.split(omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)

            let size = parts.count > 0 ? (Int64(parts[0]) ?? 0) : 0
            let compressedSize = parts.count > 1 ? (Int64(parts[1]) ?? 0) : 0
            let crc = parts.count > 6 ? parts[6] : nil
            let isDir = path.hasSuffix("/") || (parts.count > 5 && parts[5].contains("D"))

            let name: String
            if path.hasSuffix("/") {
                name = String(path.dropLast()).components(separatedBy: "/").last ?? path
            } else {
                name = path.components(separatedBy: "/").last ?? path
            }

            items.append(ArchiveItem(
                path: path,
                name: name,
                isDirectory: isDir,
                size: size,
                compressedSize: compressedSize,
                modificationDate: nil,
                permissions: nil,
                crc: crc,
                compressionMethod: "RAR"
            ))

            i += 1
        }
        return items
    }

    // MARK: - Extract

    static func extract(archiveURL: URL, options: ExtractOptions) async throws {
        guard let tool = extractionTool else {
            throw ArchiveError.toolNotFound("unrar")
        }

        try FileManager.default.createDirectory(at: options.destinationURL, withIntermediateDirectories: true)

        switch tool.type {
        case .bsdtar:
            var args = ["-x", "-f", archiveURL.path, "-C", options.destinationURL.path]
            if let selected = options.selectedPaths {
                args += selected
            }
            let result = try await ProcessRunner.run(executableURL: tool.url, arguments: args)
            if !result.succeeded {
                // Fall back to unrar
                if let unrar = ProcessRunner.findTool("unrar") {
                    try await extractWithUnrar(archiveURL, options: options, tool: unrar)
                    return
                }
                throw ArchiveError.extractionFailed(result.stderr)
            }

        case .unrar:
            try await extractWithUnrar(archiveURL, options: options, tool: tool.url)
        }
    }

    private static func extractWithUnrar(_ archiveURL: URL, options: ExtractOptions, tool: URL) async throws {
        var args = ["x"]
        if options.overwriteExisting { args.append("-o+") }
        if let pw = options.password { args.append("-p\(pw)") }
        args.append(archiveURL.path)
        if let selected = options.selectedPaths {
            args += selected
        }
        args.append(options.destinationURL.path + "/")

        let result = try await ProcessRunner.run(executableURL: tool, arguments: args)
        if result.stderr.contains("incorrect password") || result.stdout.contains("incorrect password") {
            throw ArchiveError.incorrectPassword
        }
        guard result.succeeded else {
            throw ArchiveError.extractionFailed(result.stderr + result.stdout)
        }
    }

    // MARK: - Test

    static func testArchive(at url: URL) async throws -> (success: Bool, output: String) {
        guard let tool = extractionTool else {
            throw ArchiveError.toolNotFound("unrar")
        }

        switch tool.type {
        case .bsdtar:
            let result = try await ProcessRunner.run(
                executableURL: tool.url,
                arguments: ["-t", "-f", url.path]
            )
            return (result.succeeded, result.stdout + result.stderr)

        case .unrar:
            let result = try await ProcessRunner.run(
                executableURL: tool.url,
                arguments: ["t", url.path]
            )
            return (result.succeeded, result.stdout + result.stderr)
        }
    }
}
