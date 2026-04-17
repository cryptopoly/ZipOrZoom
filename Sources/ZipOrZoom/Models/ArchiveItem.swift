import Foundation

struct ArchiveItem: Identifiable, Hashable {
    let id = UUID()
    let path: String
    let name: String
    let isDirectory: Bool
    let size: Int64
    let compressedSize: Int64
    let modificationDate: Date?
    let permissions: String?
    let crc: String?
    let compressionMethod: String?

    var parentPath: String {
        let trimmed = path.hasSuffix("/") ? String(path.dropLast()) : path
        guard let lastSlash = trimmed.lastIndex(of: "/") else { return "" }
        return String(trimmed[...lastSlash])
    }

    var compressionRatio: Double? {
        guard size > 0, compressedSize > 0 else { return nil }
        return 1.0 - (Double(compressedSize) / Double(size))
    }

    static func == (lhs: ArchiveItem, rhs: ArchiveItem) -> Bool {
        lhs.id == rhs.id
    }

    func hash(into hasher: inout Hasher) {
        hasher.combine(id)
    }
}
