import AppKit
import UserNotifications

class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        // When running as a bare executable (not a .app bundle), macOS doesn't
        // automatically make the process a foreground app. This means text fields
        // won't receive keyboard input. Setting the activation policy to .regular
        // tells macOS this is a proper GUI app that should own keyboard focus.
        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)

        // Request notification permission for health dashboard alerts
        // Guard against crash when running as bare executable (no .app bundle)
        if Bundle.main.bundleIdentifier != nil {
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
        }

        // Kick off any health checks that are due
        Task { await HealthDashboardService.shared.checkDue() }

        // WatchFolderService singleton is initialised lazily; touch it here
        // so FSEventStreams are started before the first window appears.
        _ = WatchFolderService.shared
    }

    func applicationWillTerminate(_ notification: Notification) {
        WatchFolderService.shared.stopAll()
    }

    /// Keep running after the last window closes so in-flight operations and
    /// watch folders are not killed.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }
}
