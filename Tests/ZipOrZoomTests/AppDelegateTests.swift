import AppKit
import XCTest
@testable import ZipOrZoom

final class AppDelegateTests: XCTestCase {
    /// Closing the last window must not quit while work or watch folders run.
    func testClosingLastWindowDoesNotQuit() {
        XCTAssertFalse(AppDelegate().applicationShouldTerminateAfterLastWindowClosed(NSApplication.shared))
    }
}
