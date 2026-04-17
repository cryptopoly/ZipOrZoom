import SwiftUI

@MainActor
class WatchFolderViewModel: ObservableObject {
    @Published var showAddRuleSheet = false

    let service = WatchFolderService.shared

    var rules: [WatchRule] { service.rules }
    var recentActivity: [WatchActivity] { service.recentActivity }

    func addRule(_ rule: WatchRule) {
        service.add(rule)
        objectWillChange.send()
    }

    func delete(at offsets: IndexSet) {
        service.delete(at: offsets)
        objectWillChange.send()
    }

    func toggle(_ rule: WatchRule) {
        service.toggle(rule)
        objectWillChange.send()
    }
}
