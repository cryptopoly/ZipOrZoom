import SwiftUI
import AppKit

/// A view modifier that listens for the Space key and invokes an action.
/// Compatible with macOS 13+.
struct SpaceKeyModifier: ViewModifier {
    let action: () -> Void

    @StateObject private var handler = SpaceKeyHandler()

    func body(content: Content) -> some View {
        content
            .onAppear {
                handler.start(action: action)
            }
            .onDisappear {
                handler.stop()
            }
    }
}

/// Handles the NSEvent monitor lifecycle safely via a class (reference type)
/// so the monitor reference isn't lost across SwiftUI view rebuilds.
private class SpaceKeyHandler: ObservableObject {
    private var monitor: Any?
    private var action: (() -> Void)?

    func start(action: @escaping () -> Void) {
        self.action = action
        // Remove any existing monitor before adding a new one (guards against double-appear)
        stop()
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self = self else { return event }
            if event.keyCode == 49 { // Space bar
                // Don't intercept if a text field has focus
                if let responder = NSApp.keyWindow?.firstResponder,
                   responder is NSTextView || responder is NSTextField {
                    return event
                }
                self.action?()
                return nil
            }
            return event
        }
    }

    func stop() {
        if let monitor = monitor {
            NSEvent.removeMonitor(monitor)
        }
        monitor = nil
    }

    deinit {
        stop()
    }
}

extension View {
    func onSpaceKey(perform action: @escaping () -> Void) -> some View {
        modifier(SpaceKeyModifier(action: action))
    }
}
