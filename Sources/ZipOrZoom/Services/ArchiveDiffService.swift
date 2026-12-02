import Foundation

struct ArchiveDiffEntry: Identifiable {
    let id = UUID()
    let left: ArchiveItem
    let right: ArchiveItem
    var reasons: [DiffReason]

    enum DiffReason: String {
        case sizeChanged   = "Size changed"
        case crcChanged    = "CRC changed"
        case dateChanged   = "Date changed"
    }
}

struct ArchiveDiffResult {
    let added:   [ArchiveItem]   // in right only
    let removed: [ArchiveItem]   // in left only
    let changed: [ArchiveDiffEntry]
    let leftURL:  URL
    let rightURL: URL

    var hasChanges: Bool { !added.isEmpty || !removed.isEmpty || !changed.isEmpty }
}

enum ArchiveDiffService {
    static func diff(left leftURL: URL, right rightURL: URL) async throws -> ArchiveDiffResult {
        async let leftItems  = ArchiveService.listContents(of: leftURL)
        async let rightItems = ArchiveService.listContents(of: rightURL)

        let lItems = try await leftItems
        let rItems = try await rightItems

        // Crafted archives can repeat an entry name; keep the first, never trap.
        let leftMap  = Dictionary(lItems.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })
        let rightMap = Dictionary(rItems.map { ($0.path, $0) }, uniquingKeysWith: { first, _ in first })

        let leftPaths  = Set(leftMap.keys)
        let rightPaths = Set(rightMap.keys)

        let added   = rightPaths.subtracting(leftPaths).compactMap { rightMap[$0] }
        let removed = leftPaths.subtracting(rightPaths).compactMap { leftMap[$0] }

        var changed: [ArchiveDiffEntry] = []
        for path in leftPaths.intersection(rightPaths) {
            guard let l = leftMap[path], let r = rightMap[path] else { continue }
            var reasons: [ArchiveDiffEntry.DiffReason] = []
            if l.size != r.size { reasons.append(.sizeChanged) }
            if let lc = l.crc, let rc = r.crc, lc != rc { reasons.append(.crcChanged) }
            if let ld = l.modificationDate, let rd = r.modificationDate, abs(ld.timeIntervalSince(rd)) > 1 {
                reasons.append(.dateChanged)
            }
            if !reasons.isEmpty {
                changed.append(ArchiveDiffEntry(left: l, right: r, reasons: reasons))
            }
        }

        return ArchiveDiffResult(
            added: added.sorted { $0.path < $1.path },
            removed: removed.sorted { $0.path < $1.path },
            changed: changed.sorted { $0.left.path < $1.left.path },
            leftURL: leftURL,
            rightURL: rightURL
        )
    }
}
