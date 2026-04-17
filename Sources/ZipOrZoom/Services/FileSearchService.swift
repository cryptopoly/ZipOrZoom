import Foundation

enum FileSearchService {

    /// Simple substring search
    static func search(items: [ArchiveItem], query: String, caseSensitive: Bool = false) -> [ArchiveItem] {
        guard !query.isEmpty else { return items }
        let q = caseSensitive ? query : query.lowercased()
        return items.filter { item in
            let name = caseSensitive ? item.name : item.name.lowercased()
            return name.contains(q)
        }
    }

    /// Wildcard pattern search (supports * and ?)
    static func searchWildcard(items: [ArchiveItem], pattern: String) -> [ArchiveItem] {
        let predicate = NSPredicate(format: "SELF LIKE[cd] %@", pattern)
        return items.filter { predicate.evaluate(with: $0.name) }
    }
}
