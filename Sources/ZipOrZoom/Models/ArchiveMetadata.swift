import Foundation

struct ArchiveMetadata {
    let format: ArchiveFormat
    let fileURL: URL
    let totalFiles: Int
    let totalDirectories: Int
    let totalUncompressedSize: Int64
    let totalCompressedSize: Int64
    let isPasswordProtected: Bool

    var compressionRatio: Double? {
        guard totalUncompressedSize > 0 else { return nil }
        return 1.0 - (Double(totalCompressedSize) / Double(totalUncompressedSize))
    }

    static func build(from items: [ArchiveItem], format: ArchiveFormat, fileURL: URL, isPasswordProtected: Bool = false) -> ArchiveMetadata {
        let files = items.filter { !$0.isDirectory }
        let dirs = items.filter { $0.isDirectory }
        return ArchiveMetadata(
            format: format,
            fileURL: fileURL,
            totalFiles: files.count,
            totalDirectories: dirs.count,
            totalUncompressedSize: files.reduce(0) { $0 + $1.size },
            totalCompressedSize: files.reduce(0) { $0 + $1.compressedSize },
            isPasswordProtected: isPasswordProtected
        )
    }
}
