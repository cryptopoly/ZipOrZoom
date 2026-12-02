import Foundation

/// How an archive must be listed with 7-Zip.
public enum ArchiveKind: Equatable, Sendable {
    /// 7zz lists it directly (zip, 7z, rar, tar, and single-file gz/bz2/xz/zst).
    case direct
    /// A compressed tar: 7zz only sees the inner .tar, so the listing
    /// decompresses to a pipe and lists that as tar.
    case compressedTar
}

public enum ArchiveNames {
    private static let compressedTarSuffixes = [
        ".tar.gz", ".tgz", ".tar.bz2", ".tbz2", ".tbz", ".tar.xz", ".txz", ".tar.zst", ".tzst",
    ]
    private static let directSuffixes = [
        ".zip", ".7z", ".rar", ".tar", ".gz", ".bz2", ".xz", ".zst",
    ]

    /// Suffixes the Finder extension treats as archives (extract / open).
    public static let archiveSuffixes = compressedTarSuffixes + directSuffixes + [
        ".tar.br", ".tar.lz4", ".br", ".lz4",
    ]

    public static func isArchive(_ fileName: String) -> Bool {
        let name = fileName.lowercased()
        return archiveSuffixes.contains { name.hasSuffix($0) && name.count > $0.count }
    }

    /// The listing strategy for a file name, or nil when the preview cannot list it.
    public static func kind(of fileName: String) -> ArchiveKind? {
        let name = fileName.lowercased()
        if compressedTarSuffixes.contains(where: { name.hasSuffix($0) }) { return .compressedTar }
        if directSuffixes.contains(where: { name.hasSuffix($0) }) { return .direct }
        return nil
    }

    /// A short format label such as "TAR.GZ" for the preview header.
    public static func formatLabel(of fileName: String) -> String {
        let name = fileName.lowercased()
        let aliases = [".tgz": "TAR.GZ", ".tbz2": "TAR.BZ2", ".tbz": "TAR.BZ2", ".txz": "TAR.XZ", ".tzst": "TAR.ZST"]
        for (suffix, label) in aliases where name.hasSuffix(suffix) { return label }
        for suffix in compressedTarSuffixes + directSuffixes where name.hasSuffix(suffix) {
            return String(suffix.dropFirst()).uppercased()
        }
        return "Archive"
    }
}
