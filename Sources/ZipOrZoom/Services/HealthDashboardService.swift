import Foundation
import UserNotifications

class HealthDashboardService: ObservableObject {
    static let shared = HealthDashboardService()

    @Published var entries: [HealthCheckEntry] = []

    private let key = "com.ziporzoom.healthEntries"
    private let defaults = AppGroupContainer.sharedDefaults

    init() { load() }

    // MARK: - CRUD

    func add(archiveURL: URL) {
        guard !entries.contains(where: { $0.archivePath == archiveURL.path }) else { return }
        entries.append(HealthCheckEntry(archivePath: archiveURL.path))
        save()
    }

    func delete(at offsets: IndexSet) {
        entries.remove(atOffsets: offsets)
        save()
    }

    func toggle(_ entry: HealthCheckEntry) {
        if let idx = entries.firstIndex(where: { $0.id == entry.id }) {
            entries[idx].isEnabled.toggle()
            save()
        }
    }

    // MARK: - Check

    func checkAll() async {
        for idx in entries.indices where entries[idx].isEnabled {
            await checkEntry(at: idx)
        }
        notifySummary()
    }

    func checkDue() async {
        let dueIndices = entries.indices.filter { entries[$0].isDue }
        guard !dueIndices.isEmpty else { return }
        for idx in dueIndices { await checkEntry(at: idx) }
        notifySummary()
    }

    func checkEntry(at idx: Int) async {
        guard idx < entries.count else { return }
        let url = entries[idx].archiveURL
        guard FileManager.default.fileExists(atPath: url.path) else {
            await MainActor.run {
                entries[idx].lastCheckedAt = Date()
                entries[idx].lastResult = false
                entries[idx].lastOutput = "File not found at path: \(url.path)"
                save()
            }
            return
        }
        do {
            let result = try await ArchiveService.testArchive(at: url, password: nil)
            await MainActor.run {
                entries[idx].lastCheckedAt = Date()
                entries[idx].lastResult = result.success
                entries[idx].lastOutput = result.output
                save()
            }
        } catch {
            await MainActor.run {
                entries[idx].lastCheckedAt = Date()
                entries[idx].lastResult = false
                entries[idx].lastOutput = error.localizedDescription
                save()
            }
        }
    }

    // MARK: - Persistence

    private func save() {
        if let data = try? JSONEncoder().encode(entries) {
            defaults.set(data, forKey: key)
        }
    }

    private func load() {
        guard let data = defaults.data(forKey: key),
              let decoded = try? JSONDecoder().decode([HealthCheckEntry].self, from: data) else { return }
        entries = decoded
    }

    // MARK: - Notifications

    private func notifySummary() {
        // Guard against crash when running as bare executable (no .app bundle)
        guard Bundle.main.bundleIdentifier != nil else { return }

        let failed = entries.filter { $0.lastResult == false && $0.lastCheckedAt != nil }.count
        let ok     = entries.filter { $0.lastResult == true }.count
        guard ok + failed > 0 else { return }

        let content = UNMutableNotificationContent()
        content.title = "Archive Health Check"
        if failed > 0 {
            content.body = "\(failed) archive(s) failed integrity check. \(ok) OK."
            content.sound = .default
        } else {
            content.body = "All \(ok) archive(s) passed integrity check."
        }
        let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request)
    }

    func requestNotificationPermission() {
        guard Bundle.main.bundleIdentifier != nil else { return }
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }
}
