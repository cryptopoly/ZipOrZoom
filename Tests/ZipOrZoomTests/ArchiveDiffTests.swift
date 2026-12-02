import XCTest
@testable import ZipOrZoom

final class ArchiveDiffTests: EngineTestCase {
    func testDuplicateEntryNamesDoNotCrash() async throws {
        let left = tmp.appendingPathComponent("left.zip")
        let right = tmp.appendingPathComponent("right.zip")
        try craft("zip", left, ["dup.txt", "dup.txt", "same.txt"])
        try craft("zip", right, ["dup.txt", "new.txt", "same.txt"])

        let result = try await ArchiveDiffService.diff(left: left, right: right)
        XCTAssertEqual(result.added.map(\.path), ["new.txt"])
        XCTAssertTrue(result.removed.isEmpty)
    }
}
