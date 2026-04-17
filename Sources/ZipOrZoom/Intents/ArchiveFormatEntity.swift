import AppIntents
import Foundation

@available(macOS 13.0, *)
enum ArchiveFormatEntity: String, AppEnum {
    case zip
    case tar
    case tarGz
    case tarBz2
    case tarXz
    case tarZst
    case sevenZip
    case rar

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "Archive Format")

    static var caseDisplayRepresentations: [ArchiveFormatEntity: DisplayRepresentation] = [
        .zip: "ZIP",
        .tar: "TAR",
        .tarGz: "TAR.GZ",
        .tarBz2: "TAR.BZ2",
        .tarXz: "TAR.XZ",
        .tarZst: "TAR.ZST (Zstandard)",
        .sevenZip: "7Z",
        .rar: "RAR",
    ]

    func toArchiveFormat() -> ArchiveFormat {
        switch self {
        case .zip: return .zip
        case .tar: return .tar
        case .tarGz: return .tarGz
        case .tarBz2: return .tarBz2
        case .tarXz: return .tarXz
        case .tarZst: return .tarZst
        case .sevenZip: return .sevenZip
        case .rar: return .rar
        }
    }
}
