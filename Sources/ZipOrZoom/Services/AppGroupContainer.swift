import Foundation

enum AppGroupContainer {
    static let groupID = "group.com.ziporzoom.app"
    static let suiteName = groupID

    static var sharedDefaults: UserDefaults {
        UserDefaults(suiteName: suiteName) ?? .standard
    }

    static var sharedContainerURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: groupID)
    }
}
