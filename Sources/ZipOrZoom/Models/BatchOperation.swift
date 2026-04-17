import Foundation

enum BatchOperationType: String, Codable, CaseIterable, Identifiable {
    case test    = "Test Integrity"
    case extract = "Extract All"
    case delete  = "Delete"

    var id: String { rawValue }
    var icon: String {
        switch self {
        case .test:    return "checkmark.shield"
        case .extract: return "arrow.down.to.line"
        case .delete:  return "trash"
        }
    }
}

enum BatchJobStatus {
    case pending, running, success, failed(String)

    var label: String {
        switch self {
        case .pending:       return "Pending"
        case .running:       return "Running…"
        case .success:       return "OK"
        case .failed(let m): return "Failed: \(m)"
        }
    }

    var isTerminal: Bool {
        switch self {
        case .success, .failed: return true
        default: return false
        }
    }
}

struct BatchJob: Identifiable {
    let id = UUID()
    let archiveURL: URL
    var status: BatchJobStatus = .pending

    var archiveName: String { archiveURL.lastPathComponent }
}
