import SwiftUI

@MainActor
class HealthDashboardViewModel: ObservableObject {
    private let service = HealthDashboardService.shared

    var entries: [HealthCheckEntry] { service.entries }

    @Published var isChecking: Bool = false
    @Published var checkingIndex: Int? = nil

    func addArchive() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        if panel.runModal() == .OK {
            panel.urls.forEach { service.add(archiveURL: $0) }
            objectWillChange.send()
        }
    }

    func delete(at offsets: IndexSet) {
        service.delete(at: offsets)
        objectWillChange.send()
    }

    func toggle(_ entry: HealthCheckEntry) {
        service.toggle(entry)
        objectWillChange.send()
    }

    func checkAll() async {
        isChecking = true
        await service.checkAll()
        isChecking = false
        objectWillChange.send()
    }

    func check(_ entry: HealthCheckEntry) async {
        guard let idx = service.entries.firstIndex(where: { $0.id == entry.id }) else { return }
        isChecking = true
        checkingIndex = idx
        await service.checkEntry(at: idx)
        isChecking = false
        checkingIndex = nil
        objectWillChange.send()
    }

    func removeEntry(_ entry: HealthCheckEntry) {
        if let idx = service.entries.firstIndex(where: { $0.id == entry.id }) {
            service.delete(at: IndexSet(integer: idx))
            objectWillChange.send()
        }
    }

    func repairEntry(_ entry: HealthCheckEntry) {
        NotificationCenter.default.post(
            name: .openArchiveForRepair,
            object: nil,
            userInfo: ["url": entry.archiveURL]
        )
    }

    func recompressEntry(_ entry: HealthCheckEntry) {
        NotificationCenter.default.post(
            name: .openArchiveForRecompression,
            object: nil,
            userInfo: ["url": entry.archiveURL]
        )
    }
}

extension Notification.Name {
    static let openArchiveForRepair = Notification.Name("openArchiveForRepair")
    static let openArchiveForRecompression = Notification.Name("openArchiveForRecompression")
}
