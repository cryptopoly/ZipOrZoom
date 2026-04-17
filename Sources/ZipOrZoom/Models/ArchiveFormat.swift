import Foundation
import UniformTypeIdentifiers

enum ArchiveFormat: String, CaseIterable, Identifiable, Codable {
    case zip
    case tar
    case tarGz
    case tarBz2
    case tarXz
    case gz
    case bz2
    case xz
    case rar
    case sevenZip
    case zst
    case tarZst
    case br
    case tarBr
    case lz4
    case tarLz4

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .zip: return "ZIP"
        case .tar: return "TAR"
        case .tarGz: return "TAR.GZ"
        case .tarBz2: return "TAR.BZ2"
        case .tarXz: return "TAR.XZ"
        case .gz: return "GZIP"
        case .bz2: return "BZIP2"
        case .xz: return "XZ"
        case .rar: return "RAR"
        case .sevenZip: return "7Z"
        case .zst: return "ZSTD"
        case .tarZst: return "TAR.ZST"
        case .br: return "Brotli"
        case .tarBr: return "TAR.BR"
        case .lz4: return "LZ4"
        case .tarLz4: return "TAR.LZ4"
        }
    }

    var fileExtensions: [String] {
        switch self {
        case .zip: return ["zip"]
        case .tar: return ["tar"]
        case .tarGz: return ["tar.gz", "tgz"]
        case .tarBz2: return ["tar.bz2", "tbz2", "tbz"]
        case .tarXz: return ["tar.xz", "txz"]
        case .gz: return ["gz"]
        case .bz2: return ["bz2"]
        case .xz: return ["xz"]
        case .rar: return ["rar"]
        case .sevenZip: return ["7z"]
        case .zst: return ["zst"]
        case .tarZst: return ["tar.zst", "tzst"]
        case .br: return ["br"]
        case .tarBr: return ["tar.br"]
        case .lz4: return ["lz4"]
        case .tarLz4: return ["tar.lz4"]
        }
    }

    var primaryExtension: String {
        fileExtensions[0]
    }

    var supportsPassword: Bool {
        self == .zip || self == .rar || self == .sevenZip
    }

    var supportsBrowsing: Bool {
        switch self {
        case .gz, .bz2, .xz, .zst, .br, .lz4: return false
        default: return true
        }
    }

    var supportsCreation: Bool {
        switch self {
        case .rar: return RarHandler.isRarCreationAvailable
        case .sevenZip: return ProcessRunner.findTool("7zz") != nil || ProcessRunner.findTool("7z") != nil
        case .zst, .tarZst: return ProcessRunner.findTool("zstd") != nil
        case .br, .tarBr: return ProcessRunner.findTool("brotli") != nil
        case .lz4, .tarLz4: return ProcessRunner.findTool("lz4") != nil
        default: return true
        }
    }

    /// Whether the required CLI tool for this format is installed
    var isToolInstalled: Bool {
        switch self {
        case .zip, .tar, .tarGz, .tarBz2, .tarXz, .gz, .bz2, .xz:
            return true // Built-in macOS tools
        case .rar:
            return ProcessRunner.findTool("unrar") != nil || ProcessRunner.findTool("tar") != nil
        case .sevenZip:
            return ProcessRunner.findTool("7zz") != nil || ProcessRunner.findTool("7z") != nil
        case .zst, .tarZst:
            return ProcessRunner.findTool("zstd") != nil
        case .br, .tarBr:
            return ProcessRunner.findTool("brotli") != nil
        case .lz4, .tarLz4:
            return ProcessRunner.findTool("lz4") != nil
        }
    }

    /// The FormatPlugin that provides this format, if it requires external tools
    var requiredPlugin: FormatPlugin? {
        switch self {
        case .sevenZip: return FormatPluginManager.allPlugins.first { $0.id == "7zip" }
        case .zst, .tarZst: return FormatPluginManager.allPlugins.first { $0.id == "zstd" }
        case .br, .tarBr: return FormatPluginManager.allPlugins.first { $0.id == "brotli" }
        case .lz4, .tarLz4: return FormatPluginManager.allPlugins.first { $0.id == "lz4" }
        case .rar: return FormatPluginManager.allPlugins.first { $0.id == "rar" }
        default: return nil
        }
    }

    /// Formats available for archive creation (dynamically includes formats whose tools are installed)
    static var creatableFormats: [ArchiveFormat] {
        var formats: [ArchiveFormat] = [.zip, .tar, .tarGz, .tarBz2, .tarXz]
        if ArchiveFormat.sevenZip.supportsCreation { formats.append(.sevenZip) }
        if ArchiveFormat.tarZst.supportsCreation { formats.append(.tarZst) }
        if ArchiveFormat.tarBr.supportsCreation { formats.append(.tarBr) }
        if ArchiveFormat.tarLz4.supportsCreation { formats.append(.tarLz4) }
        if RarHandler.isRarCreationAvailable { formats.append(.rar) }
        return formats
    }

    static var allContentTypes: [UTType] {
        [.zip, .gzip, .bz2, .archive, .data].compactMap { $0 }
    }

    static func detect(from url: URL) -> ArchiveFormat? {
        let name = url.lastPathComponent.lowercased()
        // Compound extensions first
        if name.hasSuffix(".tar.gz") || name.hasSuffix(".tgz") { return .tarGz }
        if name.hasSuffix(".tar.bz2") || name.hasSuffix(".tbz2") || name.hasSuffix(".tbz") { return .tarBz2 }
        if name.hasSuffix(".tar.xz") || name.hasSuffix(".txz") { return .tarXz }
        if name.hasSuffix(".tar.zst") || name.hasSuffix(".tzst") { return .tarZst }
        if name.hasSuffix(".tar.br") { return .tarBr }
        if name.hasSuffix(".tar.lz4") { return .tarLz4 }
        // Simple extensions
        if name.hasSuffix(".zip") { return .zip }
        if name.hasSuffix(".tar") { return .tar }
        if name.hasSuffix(".rar") { return .rar }
        if name.hasSuffix(".7z") { return .sevenZip }
        if name.hasSuffix(".gz") { return .gz }
        if name.hasSuffix(".bz2") { return .bz2 }
        if name.hasSuffix(".xz") { return .xz }
        if name.hasSuffix(".zst") { return .zst }
        if name.hasSuffix(".br") { return .br }
        if name.hasSuffix(".lz4") { return .lz4 }
        return nil
    }
}
