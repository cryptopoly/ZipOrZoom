import Foundation

struct WatchRule: Codable, Identifiable {
    var id = UUID()
    var folderURL: URL
    var outputFormat: ArchiveFormat
    var compressionLevel: Int
    var destinationURL: URL?   // nil = same folder as the watched folder
    var isEnabled: Bool

    var folderName: String { folderURL.lastPathComponent }

    init(
        folderURL: URL,
        outputFormat: ArchiveFormat = .zip,
        compressionLevel: Int = 5,
        destinationURL: URL? = nil,
        isEnabled: Bool = true
    ) {
        self.folderURL = folderURL
        self.outputFormat = outputFormat
        self.compressionLevel = compressionLevel
        self.destinationURL = destinationURL
        self.isEnabled = isEnabled
    }
}

struct WatchActivity: Identifiable {
    var id = UUID()
    let ruleID: UUID
    let folderName: String
    let timestamp: Date
    var status: ActivityStatus

    enum ActivityStatus {
        case running
        case success(URL)
        case failure(String)

        var label: String {
            switch self {
            case .running:           return "Archiving…"
            case .success(let url):  return "Saved → \(url.lastPathComponent)"
            case .failure(let msg):  return "Failed: \(msg)"
            }
        }

        var systemImage: String {
            switch self {
            case .running:  return "arrow.triangle.2.circlepath"
            case .success:  return "checkmark.circle.fill"
            case .failure:  return "xmark.circle.fill"
            }
        }
    }
}
