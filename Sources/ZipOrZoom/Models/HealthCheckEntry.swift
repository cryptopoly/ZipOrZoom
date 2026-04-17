import Foundation

struct HealthCheckEntry: Codable, Identifiable {
    var id: UUID = UUID()
    var archivePath: String          // stored as path string for Codable
    var isEnabled: Bool = true
    var scheduleIntervalDays: Int = 7
    var lastCheckedAt: Date? = nil
    var lastResult: Bool? = nil
    var lastOutput: String? = nil

    var archiveURL: URL { URL(fileURLWithPath: archivePath) }
    var archiveName: String { archiveURL.lastPathComponent }

    var isDue: Bool {
        guard isEnabled else { return false }
        guard let last = lastCheckedAt else { return true }
        let interval = TimeInterval(scheduleIntervalDays * 86400)
        return Date().timeIntervalSince(last) >= interval
    }

    var nextDueDate: Date? {
        guard let last = lastCheckedAt else { return Date() }
        return last.addingTimeInterval(TimeInterval(scheduleIntervalDays * 86400))
    }

    enum HealthStatus {
        case ok, failed, unchecked, running
    }

    var status: HealthStatus {
        if lastCheckedAt == nil { return .unchecked }
        return lastResult == true ? .ok : .failed
    }
}
