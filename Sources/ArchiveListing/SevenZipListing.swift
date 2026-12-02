import Foundation

public struct ArchiveEntry: Equatable, Sendable {
    /// Entry path inside the archive, without a trailing slash.
    public let path: String
    public let isDirectory: Bool
    public let size: Int64
    public let modified: Date?

    public init(path: String, isDirectory: Bool, size: Int64, modified: Date? = nil) {
        self.path = path
        self.isDirectory = isDirectory
        self.size = size
        self.modified = modified
    }
}

/// Parses `7zz l -slt` output (one `Key = value` line per field, blank line
/// between entries).
public enum SevenZipListing {

    public struct Parsed: Equatable, Sendable {
        public var entries: [ArchiveEntry]
        /// Entries dropped because their path is absolute or traverses upwards.
        public var unsafeCount: Int
    }

    public static func parse(_ output: String) -> Parsed {
        let text = output.replacingOccurrences(of: "\r\n", with: "\n")
        // Without -ba, entries start after the "----------" line; the block
        // before it describes the archive itself (its Path is the archive's
        // own absolute path). With -ba there is no such block.
        let body: Substring
        if let separator = text.range(of: "\n----------\n") {
            body = text[separator.upperBound...]
        } else if text.hasPrefix("----------\n") {
            body = text.dropFirst(11)
        } else {
            body = text[...]
        }

        var parsed = Parsed(entries: [], unsafeCount: 0)
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd HH:mm:ss"

        for block in body.components(separatedBy: "\n\n") {
            var path: String?
            var isDir = false
            var size: Int64 = 0
            var date: Date?

            for line in block.components(separatedBy: "\n") {
                if line.hasPrefix("Path = ") {
                    path = String(line.dropFirst(7))  // untrimmed: names may start or end with spaces
                    continue
                }
                let trimmed = line.trimmingCharacters(in: .whitespaces)
                if trimmed.hasPrefix("Folder = ") {
                    isDir = isDir || trimmed.hasSuffix("+")
                } else if trimmed.hasPrefix("Attributes = ") {
                    // 7zz 26 marks folders as "Attributes = D ..." instead of "Folder = +".
                    isDir = isDir || trimmed.dropFirst(13).hasPrefix("D")
                } else if trimmed.hasPrefix("Size = ") {
                    size = Int64(trimmed.dropFirst(7)) ?? 0
                } else if trimmed.hasPrefix("Modified = ") {
                    date = formatter.date(from: String(trimmed.dropFirst(11).prefix(19)))  // drop fractional seconds
                }
            }

            guard var itemPath = path, !itemPath.isEmpty else { continue }
            while itemPath.hasSuffix("/") { itemPath.removeLast() }
            guard !itemPath.isEmpty, PathSanitizer.isSafe(itemPath) else {
                parsed.unsafeCount += 1
                continue
            }
            parsed.entries.append(ArchiveEntry(path: itemPath, isDirectory: isDir, size: size, modified: date))
        }
        return parsed
    }
}
