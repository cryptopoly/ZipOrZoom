import Foundation

// MARK: - Archive Update Mode

enum ArchiveUpdateMode: String, CaseIterable, Identifiable, Codable {
    case add         // Add all files (default)
    case update      // Replace files if newer on disk
    case freshen     // Replace only files already in archive, if newer
    case synchronize // Mirror disk to archive (add/update/delete)

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .add:         return "Add"
        case .update:      return "Update"
        case .freshen:     return "Freshen"
        case .synchronize: return "Synchronize"
        }
    }

    var description: String {
        switch self {
        case .add:         return "Add all specified files"
        case .update:      return "Replace files that are newer on disk"
        case .freshen:     return "Only replace files already in the archive"
        case .synchronize: return "Mirror disk contents (adds, updates and removes)"
        }
    }
}

// MARK: - 7-Zip Compression Method

enum SevenZipMethod: String, CaseIterable, Identifiable, Codable {
    case lzma2   = "LZMA2"
    case lzma    = "LZMA"
    case ppmd    = "PPMd"
    case bzip2   = "BZip2"
    case deflate = "Deflate"

    var id: String { rawValue }

    var displayName: String { rawValue }

    var description: String {
        switch self {
        case .lzma2:   return "Default — best general-purpose compression"
        case .lzma:    return "Legacy LZMA — slightly lower memory than LZMA2"
        case .ppmd:    return "Best for plain text and documents"
        case .bzip2:   return "Good for large text files"
        case .deflate: return "Compatible, moderate compression"
        }
    }

    var cliFlag: String { "-mm=\(rawValue)" }
}

// MARK: - 7-Zip Dictionary Size

enum SevenZipDictionarySize: String, CaseIterable, Identifiable, Codable {
    case mb8   = "8m"
    case mb32  = "32m"
    case mb64  = "64m"
    case mb256 = "256m"
    case gb1   = "1g"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .mb8:   return "8 MB"
        case .mb32:  return "32 MB"
        case .mb64:  return "64 MB (default)"
        case .mb256: return "256 MB"
        case .gb1:   return "1 GB"
        }
    }

    var cliFlag: String { "-md=\(rawValue)" }
}

// MARK: - Hash Algorithm

enum HashAlgorithm: String, CaseIterable, Identifiable {
    case crc32  = "CRC32"
    case crc64  = "CRC64"
    case sha1   = "SHA1"
    case sha256 = "SHA256"
    case blake2 = "BLAKE2"

    var id: String { rawValue }

    var displayName: String { rawValue }

    var sevenZipFlag: String {
        switch self {
        case .crc32:  return "-scrcCRC32"
        case .crc64:  return "-scrcCRC64"
        case .sha1:   return "-scrcSHA1"
        case .sha256: return "-scrcSHA256"
        case .blake2: return "-scrcBLAKE2"
        }
    }
}

// MARK: - Hash Result

struct FileHashResult: Identifiable {
    let id = UUID()
    let fileURL: URL
    let algorithm: HashAlgorithm
    let hash: String

    var fileName: String { fileURL.lastPathComponent }
}
