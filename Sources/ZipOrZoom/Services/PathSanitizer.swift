import Foundation

/// Validates archive entry paths to prevent path traversal attacks (CWE-22 / Zip Slip).
enum PathSanitizer {

    /// Returns `true` if the path is safe for display and extraction.
    /// Rejects absolute paths, traversal sequences, and excessively long paths.
    static func isSafe(_ path: String) -> Bool {
        // Reject empty paths
        guard !path.isEmpty else { return false }

        // Reject absolute paths
        if path.hasPrefix("/") { return false }

        // Reject path traversal sequences
        let components = path.components(separatedBy: "/")
        for component in components {
            if component == ".." { return false }
        }

        // Reject excessively long paths (ZIP spec max is 65535 bytes)
        if path.utf8.count > 4096 { return false }

        return true
    }

    /// Filters an array of ArchiveItems, removing any with unsafe paths.
    static func sanitize(_ items: [ArchiveItem]) -> [ArchiveItem] {
        items.filter { isSafe($0.path) }
    }
}
