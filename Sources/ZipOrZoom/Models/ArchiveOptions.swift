import Foundation

struct CreateArchiveOptions {
    var format: ArchiveFormat = .zip
    var compressionLevel: Int = 6
    var password: String? = nil
    var splitSizeBytes: Int64? = nil
    var isSFX: Bool = false
    var storeSymlinks: Bool = false

    // MARK: - Update mode (Features 5 & 10)
    var updateMode: ArchiveUpdateMode = .add

    // MARK: - RAR-specific (Features 1-4)
    var recoveryRecordPercent: Int? = nil  // nil = disabled; e.g. 3 = "-rr3p"
    var solidArchive: Bool = false          // RAR -s / 7z -ms=on
    var lockArchive: Bool = false           // RAR -k (applied post-creation)
    var archiveComment: String? = nil       // RAR -z<file> / ZIP via stdin

    // MARK: - 7-Zip method tuning (Features 6-8)
    var sevenZipMethod: SevenZipMethod? = nil
    var dictionarySize: SevenZipDictionarySize? = nil
    var wordSize: Int? = nil       // -mfb=N (nil = default)
    var threadCount: Int? = nil    // nil = auto (-mmt=on)
}

struct ExtractOptions {
    var destinationURL: URL
    var password: String? = nil
    var overwriteExisting: Bool = true
    var preservePermissions: Bool = true
    var selectedPaths: [String]? = nil
}

enum ArchiveError: LocalizedError {
    case unsupportedFormat
    case listingFailed(String)
    case extractionFailed(String)
    case creationFailed(String)
    case incorrectPassword
    case passwordRequired
    case testFailed(String)
    case splitFailed(String)
    case toolNotFound(String)
    case rarCreationNotSupported
    case updateFailed(String)
    case checksumFailed(String)
    case lockFailed(String)
    case commentFailed(String)

    var errorDescription: String? {
        switch self {
        case .unsupportedFormat: return "Unsupported archive format"
        case .listingFailed(let msg): return "Failed to list archive contents: \(msg)"
        case .extractionFailed(let msg): return "Extraction failed: \(msg)"
        case .creationFailed(let msg): return "Archive creation failed: \(msg)"
        case .incorrectPassword: return "Incorrect password"
        case .passwordRequired: return "This archive is password protected"
        case .testFailed(let msg): return "Archive test failed: \(msg)"
        case .splitFailed(let msg): return "Split operation failed: \(msg)"
        case .toolNotFound(let tool): return "\(tool) not found. Install it via Homebrew: brew install \(tool)"
        case .rarCreationNotSupported: return "RAR creation requires the proprietary 'rar' tool. Install via: brew install rar"
        case .updateFailed(let msg): return "Archive update failed: \(msg)"
        case .checksumFailed(let msg): return "Checksum failed: \(msg)"
        case .lockFailed(let msg): return "Failed to lock archive: \(msg)"
        case .commentFailed(let msg): return "Failed to set archive comment: \(msg)"
        }
    }
}
