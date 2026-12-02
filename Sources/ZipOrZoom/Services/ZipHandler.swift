import Foundation

enum ZipHandler {
    private static let zipURL = URL(fileURLWithPath: "/usr/bin/zip")
    private static let unzipURL = URL(fileURLWithPath: "/usr/bin/unzip")

    /// unzip replaces non-ASCII bytes in names with "?" unless the locale is UTF-8.
    private static var utf8Environment: [String: String] {
        ProcessInfo.processInfo.environment.merging(["LC_ALL": "en_US.UTF-8"]) { _, new in new }
    }

    private static var sevenZipURL: URL? {
        ProcessRunner.findTool("7zz") ?? ProcessRunner.findTool("7z")
    }

    /// zip and unzip treat member names as wildcard patterns; a backslash
    /// makes the next character literal.
    static func escapeWildcards(_ name: String) -> String {
        var escaped = ""
        for ch in name {
            if "*?[]\\".contains(ch) { escaped.append("\\") }
            escaped.append(ch)
        }
        return escaped
    }

    /// unzip also has no "--", so a leading "-" is escaped as well.
    static func escapeUnzipPattern(_ name: String) -> String {
        let escaped = escapeWildcards(name)
        return escaped.hasPrefix("-") ? "\\" + escaped : escaped
    }

    // MARK: - List contents

    static func listContents(of archiveURL: URL, password: String? = nil) async throws -> [ArchiveItem] {
        // unzip prints decomposed (NFD) accents, as written by macOS, as "?";
        // 7-Zip reports names byte-exact, so prefer it when installed.
        if sevenZipURL != nil {
            return try await SevenZipHandler.listContents(of: archiveURL, password: password)
        }
        return try await listContentsWithUnzip(of: archiveURL, password: password)
    }

    static func listContentsWithUnzip(of archiveURL: URL, password: String? = nil) async throws -> [ArchiveItem] {
        var args = ["-ZTs"]  // zipinfo-style with totals
        if let pw = password { args += ["-P", pw] }
        args.append(archiveURL.path)

        let result = try await ProcessRunner.run(executableURL: unzipURL, arguments: args, environment: utf8Environment)

        if result.stderr.contains("incorrect password") || result.stderr.contains("bad password") {
            throw ArchiveError.incorrectPassword
        }
        if result.stderr.contains("password") && !result.succeeded {
            throw ArchiveError.passwordRequired
        }

        // Fall back to unzip -v for more reliable parsing
        return try await listContentsVerbose(of: archiveURL, password: password)
    }

    private static func listContentsVerbose(of archiveURL: URL, password: String? = nil) async throws -> [ArchiveItem] {
        var args = ["-v"]
        if let pw = password { args += ["-P", pw] }
        args.append(archiveURL.path)

        let result = try await ProcessRunner.run(executableURL: unzipURL, arguments: args, environment: utf8Environment)

        if result.stderr.contains("incorrect password") || result.stderr.contains("bad password") {
            throw ArchiveError.incorrectPassword
        }
        if result.stderr.contains("password") && !result.succeeded {
            throw ArchiveError.passwordRequired
        }
        guard result.succeeded || result.exitCode == 1 else {
            throw ArchiveError.listingFailed(result.stderr)
        }

        return parseUnzipVerbose(result.stdout)
    }

    private static func parseUnzipVerbose(_ output: String) -> [ArchiveItem] {
        let lines = output.components(separatedBy: "\n")
        var items: [ArchiveItem] = []
        var separatorCount = 0

        for line in lines {
            if line.trimmingCharacters(in: .whitespaces).hasPrefix("-------") ||
               line.trimmingCharacters(in: .whitespaces).hasPrefix("--------") {
                separatorCount += 1
                if separatorCount >= 2 { break }
                continue
            }
            guard separatorCount == 1 else { continue }

            // Format: Length  Method  Size  Cmpr  Date  Time  CRC-32  Name
            // Seven space-separated columns, then exactly two spaces, then the
            // name verbatim (it may itself start with or contain spaces).
            var rest = Substring(line)
            var parts: [String] = []
            while parts.count < 7 {
                rest = rest.drop(while: { $0 == " " })
                guard let end = rest.firstIndex(of: " ") else { break }
                parts.append(String(rest[..<end]))
                rest = rest[end...]
            }
            guard parts.count == 7, rest.hasPrefix("  "), rest.count > 2 else { continue }

            let size = Int64(parts[0]) ?? 0
            let method = parts[1]
            let compressedSize = Int64(parts[2]) ?? 0
            let dateStr = parts[4]
            let timeStr = parts[5]
            let crc = parts[6]
            let path = String(rest.dropFirst(2))
            let isDir = path.hasSuffix("/")
            let name = isDir
                ? String(path.dropLast()).components(separatedBy: "/").last ?? path
                : path.components(separatedBy: "/").last ?? path

            items.append(ArchiveItem(
                path: path,
                name: name,
                isDirectory: isDir,
                size: size,
                compressedSize: compressedSize,
                modificationDate: parseZipDate(dateStr, timeStr),
                permissions: nil,
                crc: crc,
                compressionMethod: method
            ))
        }
        return items
    }

    private static func parseZipDate(_ date: String, _ time: String) -> Date? {
        let formatter = DateFormatter()
        formatter.dateFormat = "MM-dd-yyyy HH:mm"
        if let d = formatter.date(from: "\(date) \(time)") { return d }
        formatter.dateFormat = "yyyy-MM-dd HH:mm"
        return formatter.date(from: "\(date) \(time)")
    }

    // MARK: - Extract

    static func extract(archiveURL: URL, options: ExtractOptions) async throws {
        try FileManager.default.createDirectory(at: options.destinationURL, withIntermediateDirectories: true)

        // unzip cannot decrypt AES-256 entries; 7-Zip handles AES and ZipCrypto.
        if let pw = options.password, let sevenZip = sevenZipURL {
            var args = ["x", "-tzip", "-spd", "-p\(pw)", "-o\(options.destinationURL.path)"]
            args.append(options.overwriteExisting ? "-aoa" : "-aos")
            args += ["--", archiveURL.path] + (options.selectedPaths ?? [])
            let result = try await ProcessRunner.run(executableURL: sevenZip, arguments: args)
            if (result.stdout + result.stderr).contains("Wrong password") {
                throw ArchiveError.incorrectPassword
            }
            guard result.succeeded else {
                throw ArchiveError.extractionFailed(result.stderr + result.stdout)
            }
            return
        }

        var args: [String] = []
        if options.overwriteExisting { args.append("-o") }
        if let pw = options.password { args += ["-P", pw] }
        args += ["-d", options.destinationURL.path]
        args.append(archiveURL.path)
        if let selected = options.selectedPaths {
            args += selected.map(escapeUnzipPattern)
        }

        let result = try await ProcessRunner.run(executableURL: unzipURL, arguments: args, environment: utf8Environment)
        if result.stderr.contains("incorrect password") {
            throw ArchiveError.incorrectPassword
        }
        guard result.succeeded || result.exitCode == 1 else {
            throw ArchiveError.extractionFailed(result.stderr)
        }
    }

    // MARK: - Create

    static func createArchive(at archiveURL: URL, from sources: [URL], options: CreateArchiveOptions) async throws {
        if let pw = options.password {
            try await createEncryptedArchive(at: archiveURL, from: sources, password: pw, options: options)
            return
        }

        var args: [String] = ["-r", "-nw"]  // -nw: names are literal, not wildcards
        args.append("-\(options.compressionLevel)")

        if options.storeSymlinks { args.append("-y") }

        // Feature 5: Update mode
        switch options.updateMode {
        case .add:         break  // default: no extra flag
        case .update:      args.append("-u")
        case .freshen:     args.append("-f")
        case .synchronize: args.append("-FS")
        }

        // Feature 4: Archive comment (zip reads comment from stdin via -z)
        let hasComment = options.archiveComment.map { !$0.isEmpty } ?? false
        if hasComment {
            args.append("-z")
        }

        args.append(archiveURL.path)
        args.append("--")

        let parentDir = sources[0].deletingLastPathComponent()
        let sourceNames = sources.map { $0.lastPathComponent }
        args += sourceNames

        if hasComment, let comment = options.archiveComment {
            let stdinData = Data((comment + "\n").utf8)
            let result = try await ProcessRunner.run(
                executableURL: zipURL,
                arguments: args,
                currentDirectoryURL: parentDir,
                stdinData: stdinData
            )
            guard result.succeeded else {
                throw ArchiveError.creationFailed(result.stderr)
            }
        } else {
            let result = try await ProcessRunner.run(
                executableURL: zipURL,
                arguments: args,
                currentDirectoryURL: parentDir
            )
            guard result.succeeded else {
                throw ArchiveError.creationFailed(result.stderr)
            }
        }
    }

    /// Password-protected ZIPs are written by 7-Zip with AES-256. Info-ZIP
    /// `zip` only offers weak ZipCrypto, so there is no silent fallback.
    private static func createEncryptedArchive(at archiveURL: URL, from sources: [URL], password: String,
                                               options: CreateArchiveOptions) async throws {
        guard let sevenZip = sevenZipURL else {
            throw ArchiveError.toolNotFound("sevenzip")
        }

        var args: [String]
        switch options.updateMode {
        case .add:         args = ["a"]
        case .update:      args = ["u"]
        case .freshen:     args = ["u", "-up1q1r0x1y2z1w2"]
        case .synchronize: args = ["u", "-up1q0r2x1y2z1w2"]
        }
        args += ["-tzip", "-mem=AES256", "-mx=\(options.compressionLevel)", "-p\(password)", "-spd"]
        if options.storeSymlinks { args.append("-snl") }
        args += ["--", archiveURL.path]

        let parentDir = sources[0].deletingLastPathComponent()
        args += sources.map { $0.lastPathComponent }

        let result = try await ProcessRunner.run(executableURL: sevenZip, arguments: args, currentDirectoryURL: parentDir)
        guard result.succeeded else {
            throw ArchiveError.creationFailed(result.stderr + result.stdout)
        }

        if let comment = options.archiveComment, !comment.isEmpty {
            let commentResult = try await ProcessRunner.run(
                executableURL: zipURL,
                arguments: ["-z", archiveURL.path],
                stdinData: Data((comment + "\n").utf8)
            )
            guard commentResult.succeeded else {
                throw ArchiveError.commentFailed(commentResult.stderr)
            }
        }
    }

    // MARK: - Read archive comment (Feature 4)

    static func readComment(from archiveURL: URL) async -> String? {
        // unzip -z prints the archive comment
        let result = try? await ProcessRunner.run(
            executableURL: unzipURL,
            arguments: ["-z", archiveURL.path]
        )
        guard let output = result?.stdout else { return nil }
        // unzip -z output: first line is archive name, rest is the comment
        let lines = output.components(separatedBy: "\n").dropFirst()
        let comment = lines.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        return comment.isEmpty ? nil : comment
    }

    // MARK: - Delete entries

    static func deleteEntries(from archiveURL: URL, paths: [String]) async throws {
        // zip -d archive.zip -- file1 file2 ...  with wildcard characters escaped
        // (-nw is not reliable for -d: it can still match every entry).
        var args = ["-d", archiveURL.path, "--"]
        args += paths.map(escapeWildcards)

        let result = try await ProcessRunner.run(executableURL: zipURL, arguments: args)
        guard result.succeeded else {
            throw ArchiveError.extractionFailed("Failed to delete entries: \(result.stderr)")
        }
    }

    // MARK: - Repair

    static func repair(archiveURL: URL, outputURL: URL) async throws -> String {
        // zip -FF broken.zip --out fixed.zip
        let result = try await ProcessRunner.run(
            executableURL: zipURL,
            arguments: ["-FF", archiveURL.path, "--out", outputURL.path]
        )
        if result.succeeded {
            return "Archive repaired successfully. Repaired archive saved to: \(outputURL.lastPathComponent)"
        } else {
            // zip -FF may still produce partial output even on failure
            let output = result.stdout + result.stderr
            if FileManager.default.fileExists(atPath: outputURL.path) {
                return "Partial repair completed (some errors encountered). Repaired archive saved to: \(outputURL.lastPathComponent)\n\n\(output)"
            }
            throw ArchiveError.testFailed("Repair failed: \(output)")
        }
    }

    // MARK: - Test

    static func testArchive(at url: URL, password: String? = nil) async throws -> (success: Bool, output: String) {
        // unzip cannot decrypt AES-256 entries; 7-Zip handles AES and ZipCrypto.
        if let pw = password, let sevenZip = sevenZipURL {
            let result = try await ProcessRunner.run(executableURL: sevenZip, arguments: ["t", "-tzip", "-p\(pw)", "--", url.path])
            let output = result.stdout + result.stderr
            return (result.succeeded && output.contains("Everything is Ok"), output)
        }

        var args = ["-t"]
        if let pw = password { args += ["-P", pw] }
        args.append(url.path)

        let result = try await ProcessRunner.run(executableURL: unzipURL, arguments: args)
        let success = result.succeeded && result.stdout.contains("No errors detected")
        return (success, result.stdout + result.stderr)
    }
}
