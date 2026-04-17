import Foundation

enum ZipHandler {
    private static let zipURL = URL(fileURLWithPath: "/usr/bin/zip")
    private static let unzipURL = URL(fileURLWithPath: "/usr/bin/unzip")

    // MARK: - List contents

    static func listContents(of archiveURL: URL, password: String? = nil) async throws -> [ArchiveItem] {
        var args = ["-ZTs"]  // zipinfo-style with totals
        if let pw = password { args += ["-P", pw] }
        args.append(archiveURL.path)

        let result = try await ProcessRunner.run(executableURL: unzipURL, arguments: args)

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

        let result = try await ProcessRunner.run(executableURL: unzipURL, arguments: args)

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

            let trimmed = line.trimmingCharacters(in: .whitespaces)
            guard !trimmed.isEmpty else { continue }

            // Format: Length  Method  Size  Cmpr  Date  Time  CRC-32  Name
            let parts = trimmed.split(maxSplits: 7, omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)
            guard parts.count >= 8 else { continue }

            let size = Int64(parts[0]) ?? 0
            let method = parts[1]
            let compressedSize = Int64(parts[2]) ?? 0
            let dateStr = parts[4]
            let timeStr = parts[5]
            let crc = parts[6]
            let path = parts[7]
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
        var args: [String] = []
        if options.overwriteExisting { args.append("-o") }
        if let pw = options.password { args += ["-P", pw] }
        args.append(archiveURL.path)
        if let selected = options.selectedPaths {
            args += selected
        }
        args += ["-d", options.destinationURL.path]

        try FileManager.default.createDirectory(at: options.destinationURL, withIntermediateDirectories: true)

        let result = try await ProcessRunner.run(executableURL: unzipURL, arguments: args)
        if result.stderr.contains("incorrect password") {
            throw ArchiveError.incorrectPassword
        }
        guard result.succeeded || result.exitCode == 1 else {
            throw ArchiveError.extractionFailed(result.stderr)
        }
    }

    // MARK: - Create

    static func createArchive(at archiveURL: URL, from sources: [URL], options: CreateArchiveOptions) async throws {
        var args: [String] = ["-r"]
        args.append("-\(options.compressionLevel)")

        if let pw = options.password {
            args += ["--password", pw]
        }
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
        // zip -d archive.zip file1 file2 ...
        var args = ["-d", archiveURL.path]
        args += paths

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
        var args = ["-t"]
        if let pw = password { args += ["-P", pw] }
        args.append(url.path)

        let result = try await ProcessRunner.run(executableURL: unzipURL, arguments: args)
        let success = result.succeeded && result.stdout.contains("No errors detected")
        return (success, result.stdout + result.stderr)
    }
}
