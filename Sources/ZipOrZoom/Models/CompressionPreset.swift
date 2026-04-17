import Foundation

struct CompressionPreset: Codable, Identifiable, Equatable {
    var id: UUID = UUID()
    var name: String
    var format: ArchiveFormat
    var compressionLevel: Int
    var password: String?
    var solidArchive: Bool
    var recoveryRecordPercent: Int?
    var archiveComment: String?
    var sevenZipMethod: SevenZipMethod?
    var dictionarySize: SevenZipDictionarySize?
    var splitSizeBytes: Int64?
    var updateMode: ArchiveUpdateMode

    static let defaultPresets: [CompressionPreset] = [
        CompressionPreset(
            name: "Quick ZIP",
            format: .zip,
            compressionLevel: 3,
            password: nil,
            solidArchive: false,
            recoveryRecordPercent: nil,
            archiveComment: nil,
            sevenZipMethod: nil,
            dictionarySize: nil,
            splitSizeBytes: nil,
            updateMode: .add
        ),
        CompressionPreset(
            name: "Best Compression (7z)",
            format: .sevenZip,
            compressionLevel: 9,
            password: nil,
            solidArchive: true,
            recoveryRecordPercent: nil,
            archiveComment: nil,
            sevenZipMethod: .lzma2,
            dictionarySize: .mb256,
            splitSizeBytes: nil,
            updateMode: .add
        ),
        CompressionPreset(
            name: "Email Attachment",
            format: .zip,
            compressionLevel: 6,
            password: nil,
            solidArchive: false,
            recoveryRecordPercent: nil,
            archiveComment: nil,
            sevenZipMethod: nil,
            dictionarySize: nil,
            splitSizeBytes: 25 * 1024 * 1024,
            updateMode: .add
        ),
        CompressionPreset(
            name: "Secure RAR",
            format: .rar,
            compressionLevel: 5,
            password: nil,
            solidArchive: true,
            recoveryRecordPercent: 3,
            archiveComment: nil,
            sevenZipMethod: nil,
            dictionarySize: nil,
            splitSizeBytes: nil,
            updateMode: .add
        ),
        CompressionPreset(
            name: "Photo Backup",
            format: .zip,
            compressionLevel: 0,
            password: nil,
            solidArchive: false,
            recoveryRecordPercent: nil,
            archiveComment: nil,
            sevenZipMethod: nil,
            dictionarySize: nil,
            splitSizeBytes: nil,
            updateMode: .add
        )
    ]
}
