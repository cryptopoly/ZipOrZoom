import Foundation

/// Rejects archive entry paths that could escape a destination folder
/// (CWE-22 / Zip Slip). The preview never writes files, but it hides such
/// entries and reports how many it hid.
public enum PathSanitizer {

    /// Returns `true` if the path is safe for display and extraction.
    /// Rejects absolute paths, traversal sequences, and excessively long paths.
    public static func isSafe(_ path: String) -> Bool {
        let normalizedPath = path.replacingOccurrences(of: "\\", with: "/")

        guard !normalizedPath.isEmpty else { return false }

        // Absolute paths, including ones hidden behind leading whitespace.
        if normalizedPath.trimmingCharacters(in: .whitespaces).hasPrefix("/") { return false }

        // Windows drive paths
        if normalizedPath.range(of: #"^\s*[A-Za-z]:"#, options: .regularExpression) != nil {
            return false
        }

        if normalizedPath.contains("\0") { return false }

        // Some extractors trim whitespace, so " .." counts as traversal too.
        for component in normalizedPath.components(separatedBy: "/") {
            if component.trimmingCharacters(in: .whitespaces) == ".." { return false }
        }

        // ZIP spec max is 65535 bytes; anything this long is hostile.
        if normalizedPath.utf8.count > 4096 { return false }

        return true
    }
}
