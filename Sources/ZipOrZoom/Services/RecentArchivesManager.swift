import Foundation

/// Tracks the most recently opened archives using UserDefaults.
struct RecentArchivesManager {
    private static let key = "recentArchives"
    private static let maxCount = 10

    static var recentURLs: [URL] {
        guard let bookmarks = UserDefaults.standard.array(forKey: key) as? [Data] else { return [] }
        return bookmarks.compactMap { data in
            var stale = false
            guard let url = try? URL(
                resolvingBookmarkData: data,
                options: .withSecurityScope,
                bookmarkDataIsStale: &stale
            ) else {
                // Try without security scope (fallback bookmarks)
                return try? URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale)
            }
            return url
        }.filter { FileManager.default.fileExists(atPath: $0.path) }
    }

    static func recordOpen(_ url: URL) {
        var bookmarks = UserDefaults.standard.array(forKey: key) as? [Data] ?? []

        // Remove existing entry for same path
        let existingPaths = resolveAllBookmarks(bookmarks).map(\.path)
        if let idx = existingPaths.firstIndex(of: url.path) {
            bookmarks.remove(at: idx)
        }

        // Create bookmark — try security-scoped first, fall back to plain
        let newBookmark: Data
        if let scoped = try? url.bookmarkData(
            options: .withSecurityScope,
            includingResourceValuesForKeys: nil,
            relativeTo: nil
        ) {
            newBookmark = scoped
        } else if let plain = try? url.bookmarkData() {
            newBookmark = plain
        } else {
            return // Can't bookmark this URL at all
        }

        bookmarks.insert(newBookmark, at: 0)
        if bookmarks.count > maxCount {
            bookmarks = Array(bookmarks.prefix(maxCount))
        }
        UserDefaults.standard.set(bookmarks, forKey: key)
    }

    static func clearRecents() {
        UserDefaults.standard.removeObject(forKey: key)
    }

    // MARK: - Private

    private static func resolveAllBookmarks(_ bookmarks: [Data]) -> [URL] {
        bookmarks.compactMap { data in
            var stale = false
            if let url = try? URL(resolvingBookmarkData: data, options: .withSecurityScope, bookmarkDataIsStale: &stale) {
                return url
            }
            return try? URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale)
        }
    }
}
