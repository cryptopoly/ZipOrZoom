import Foundation

enum ArchiveService {

    // MARK: - List contents

    static func listContents(of url: URL, password: String? = nil) async throws -> [ArchiveItem] {
        guard let format = ArchiveFormat.detect(from: url) else {
            throw ArchiveError.unsupportedFormat
        }

        let items: [ArchiveItem]
        switch format {
        case .zip:
            items = try await ZipHandler.listContents(of: url, password: password)
        case .tar, .tarGz, .tarBz2, .tarXz:
            items = try await TarHandler.listContents(of: url, format: format)
        case .tarZst, .tarBr, .tarLz4:
            items = try await TarHandler.listContents(of: url, format: format)
        case .rar:
            items = try await RarHandler.listContents(of: url, password: password)
        case .sevenZip:
            items = try await SevenZipHandler.listContents(of: url, password: password)
        case .gz, .bz2, .xz, .zst, .br, .lz4:
            items = StandaloneCompressorHandler.listContents(of: url, format: format)
        }

        let safeItems = PathSanitizer.sanitize(items)
        guard safeItems.count == items.count else {
            throw ArchiveError.listingFailed("Archive contains unsafe entry paths.")
        }
        return safeItems
    }

    // MARK: - Extract

    static func extract(url: URL, options: ExtractOptions) async throws {
        guard let format = ArchiveFormat.detect(from: url) else {
            throw ArchiveError.unsupportedFormat
        }

        _ = try await listContents(of: url, password: options.password)
        var normalizedOptions = options
        normalizedOptions.selectedPaths = try PathSanitizer.normalizeSelectedPaths(options.selectedPaths)

        switch format {
        case .zip:
            try await ZipHandler.extract(archiveURL: url, options: normalizedOptions)
        case .tar, .tarGz, .tarBz2, .tarXz:
            try await TarHandler.extract(archiveURL: url, format: format, options: normalizedOptions)
        case .tarZst, .tarBr, .tarLz4:
            try await TarHandler.extract(archiveURL: url, format: format, options: normalizedOptions)
        case .rar:
            try await RarHandler.extract(archiveURL: url, options: normalizedOptions)
        case .sevenZip:
            try await SevenZipHandler.extract(archiveURL: url, options: normalizedOptions)
        case .gz, .bz2, .xz, .zst, .br, .lz4:
            try await StandaloneCompressorHandler.decompress(archiveURL: url, format: format, to: normalizedOptions.destinationURL)
        }
    }

    // MARK: - Create

    static func createArchive(at url: URL, from sources: [URL], options: CreateArchiveOptions) async throws {
        guard options.format.supportsCreation else {
            throw ArchiveError.toolNotFound(options.format.displayName)
        }

        switch options.format {
        case .zip:
            try await ZipHandler.createArchive(at: url, from: sources, options: options)
        case .tar, .tarGz, .tarBz2, .tarXz:
            try await TarHandler.createArchive(at: url, from: sources, format: options.format, compressionLevel: options.compressionLevel)
        case .tarZst, .tarBr, .tarLz4:
            try await TarHandler.createArchive(at: url, from: sources, format: options.format, compressionLevel: options.compressionLevel)
        case .gz, .bz2, .xz, .zst, .br, .lz4:
            guard sources.count == 1 else {
                throw ArchiveError.creationFailed("Standalone compression only supports a single file. Use TAR.\(options.format.primaryExtension) for multiple files.")
            }
            _ = try await StandaloneCompressorHandler.compress(fileURL: sources[0], format: options.format, level: options.compressionLevel)
        case .rar:
            if RarHandler.isRarCreationAvailable {
                try await RarHandler.createArchive(at: url, from: sources, options: options)
            } else {
                throw ArchiveError.rarCreationNotSupported
            }
        case .sevenZip:
            try await SevenZipHandler.createArchive(at: url, from: sources, options: options)
        }
    }

    // MARK: - Test

    static func testArchive(at url: URL, password: String? = nil) async throws -> (success: Bool, output: String) {
        guard let format = ArchiveFormat.detect(from: url) else {
            throw ArchiveError.unsupportedFormat
        }

        switch format {
        case .zip:
            return try await ZipHandler.testArchive(at: url, password: password)
        case .tar, .tarGz, .tarBz2, .tarXz, .tarZst, .tarBr, .tarLz4:
            return try await TarHandler.testArchive(at: url, format: format)
        case .rar:
            return try await RarHandler.testArchive(at: url)
        case .sevenZip:
            return try await SevenZipHandler.testArchive(at: url, password: password)
        case .gz, .bz2, .xz, .zst, .br, .lz4:
            return try await StandaloneCompressorHandler.testArchive(at: url, format: format)
        }
    }

    // MARK: - Detect format

    static func detectFormat(of url: URL) -> ArchiveFormat? {
        ArchiveFormat.detect(from: url)
    }
}
