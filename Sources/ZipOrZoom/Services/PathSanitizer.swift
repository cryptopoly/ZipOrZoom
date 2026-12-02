import Foundation

/// Validates archive entry paths to prevent path traversal attacks (CWE-22 / Zip Slip).
enum PathSanitizer {

    private static func normalized(_ path: String) -> String {
        path.replacingOccurrences(of: "\\", with: "/")
    }

    /// Returns `true` if the path is safe for display and extraction.
    /// Rejects absolute paths, traversal sequences, and excessively long paths.
    static func isSafe(_ path: String) -> Bool {
        let normalizedPath = normalized(path)

        // Reject empty paths
        guard !normalizedPath.isEmpty else { return false }

        // Reject absolute paths
        if normalizedPath.hasPrefix("/") || normalizedPath.hasPrefix("//") { return false }

        // Reject Windows drive paths
        if normalizedPath.range(of: #"^[A-Za-z]:"# , options: .regularExpression) != nil {
            return false
        }

        // Reject embedded null bytes
        if normalizedPath.contains("\0") { return false }

        // Reject path traversal sequences
        let components = normalizedPath.components(separatedBy: "/")
        // Some extractors trim whitespace, so " .." counts as traversal too.
        for component in components {
            if component.trimmingCharacters(in: .whitespaces) == ".." { return false }
        }

        // Reject excessively long paths (ZIP spec max is 65535 bytes)
        if normalizedPath.utf8.count > 4096 { return false }

        return true
    }

    /// Filters an array of ArchiveItems, removing any with unsafe paths.
    static func sanitize(_ items: [ArchiveItem]) -> [ArchiveItem] {
        items.filter { isSafe($0.path) }
    }

    static func normalizeSelectedPaths(_ paths: [String]?) throws -> [String]? {
        guard let paths, !paths.isEmpty else { return nil }

        return try paths.map { rawPath in
            let normalizedPath = normalized(rawPath)
                .replacingOccurrences(of: #"/+$"#, with: "", options: .regularExpression)
            guard isSafe(normalizedPath) else {
                throw ArchiveError.extractionFailed("Archive contains unsafe entry paths.")
            }
            return normalizedPath
        }
    }
}
