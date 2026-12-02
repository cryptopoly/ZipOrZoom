import XCTest
@testable import ArchiveListing

final class PathSanitizerTests: XCTestCase {
    func testRejectsTraversalHiddenBehindWhitespace() {
        XCTAssertFalse(PathSanitizer.isSafe(" ../evil"))
        XCTAssertFalse(PathSanitizer.isSafe("a/ .. /b"))
        XCTAssertFalse(PathSanitizer.isSafe("../evil"))
        XCTAssertFalse(PathSanitizer.isSafe("/abs/evil"))
        XCTAssertFalse(PathSanitizer.isSafe(" /abs/evil"))
        XCTAssertFalse(PathSanitizer.isSafe("a/../../evil"))
        XCTAssertFalse(PathSanitizer.isSafe("C:\\evil"))
        XCTAssertFalse(PathSanitizer.isSafe("a\\..\\evil"))
        XCTAssertFalse(PathSanitizer.isSafe(""))
    }

    func testAcceptsOrdinaryNames() {
        XCTAssertTrue(PathSanitizer.isSafe("a.txt"))
        XCTAssertTrue(PathSanitizer.isSafe("  two  spaces.txt"))
        XCTAssertTrue(PathSanitizer.isSafe("dir/..hidden"))
        XCTAssertTrue(PathSanitizer.isSafe("-C/abs/dir"))
    }
}

final class SevenZipListingTests: XCTestCase {
    func testSkipsArchiveHeaderBlockAndDetectsDirectories() {
        let output = """

        7-Zip (z) 26.00 (arm64) : Copyright (c) 1999-2026 Igor Pavlov

        Listing archive: /tmp/t.7z

        --
        Path = /tmp/t.7z
        Type = 7z
        Physical Size = 200

        ----------
        Path = dir
        Size = 0
        Modified = 2026-12-02 12:36:42.7498882
        Attributes = D drwxr-xr-x

        Path = a.txt
        Size = 3
        Packed Size = 13
        Modified = 2026-12-02 12:36:42.7498429
        Attributes = A -rw-r--r--

        Path = dir/b c.txt
        Size = 6
        Attributes = A -rw-r--r--

        """
        let parsed = SevenZipListing.parse(output)
        XCTAssertEqual(parsed.entries.map(\.path), ["dir", "a.txt", "dir/b c.txt"])
        XCTAssertEqual(parsed.entries.map(\.isDirectory), [true, false, false])
        XCTAssertEqual(parsed.entries[1].size, 3)
        XCTAssertNotNil(parsed.entries[1].modified)
        XCTAssertEqual(parsed.unsafeCount, 0)
    }

    func testBareListingWithFolderFlagAndCRLF() {
        let output = "Path = docs/\r\nFolder = +\r\nSize = 0\r\n\r\nPath =  lead and trail \r\nFolder = -\r\nSize = 12\r\n"
        let parsed = SevenZipListing.parse(output)
        XCTAssertEqual(parsed.entries, [
            ArchiveEntry(path: "docs", isDirectory: true, size: 0),
            ArchiveEntry(path: " lead and trail ", isDirectory: false, size: 12),
        ])
    }

    func testUnsafePathsAreHiddenAndCounted() {
        let output = "Path = ../evil\nSize = 1\n\nPath = /etc/passwd\nSize = 1\n\nPath = ok.txt\nSize = 1\n"
        let parsed = SevenZipListing.parse(output)
        XCTAssertEqual(parsed.entries.map(\.path), ["ok.txt"])
        XCTAssertEqual(parsed.unsafeCount, 2)
    }
}

final class ArchiveNamesTests: XCTestCase {
    func testKinds() {
        XCTAssertEqual(ArchiveNames.kind(of: "A.ZIP"), .direct)
        XCTAssertEqual(ArchiveNames.kind(of: "a.7z"), .direct)
        XCTAssertEqual(ArchiveNames.kind(of: "a.rar"), .direct)
        XCTAssertEqual(ArchiveNames.kind(of: "a.tar"), .direct)
        XCTAssertEqual(ArchiveNames.kind(of: "a.gz"), .direct)
        for name in ["a.tar.gz", "a.tgz", "a.tar.bz2", "a.tbz2", "a.tar.xz", "a.txz", "a.tar.zst", "a.tzst"] {
            XCTAssertEqual(ArchiveNames.kind(of: name), .compressedTar, name)
        }
        XCTAssertNil(ArchiveNames.kind(of: "notes.txt"))
        XCTAssertEqual(ArchiveNames.formatLabel(of: "x.tgz"), "TAR.GZ")
        XCTAssertEqual(ArchiveNames.formatLabel(of: "x.tar.zst"), "TAR.ZST")
        XCTAssertEqual(ArchiveNames.formatLabel(of: "x.7z"), "7Z")
        XCTAssertTrue(ArchiveNames.isArchive("x.tar.lz4"))
        XCTAssertFalse(ArchiveNames.isArchive(".zip"))
        XCTAssertFalse(ArchiveNames.isArchive("zip"))
    }
}

final class HandOffURLTests: XCTestCase {
    func testEncodesEveryReservedCharacter() throws {
        let path = "/Users/me/a & b=c+d #1 %20 ü?.zip"
        let url = try XCTUnwrap(HandOffURL.make(.extract, paths: [path, "/tmp/x"]))
        XCTAssertEqual(url.scheme, "ziporzoom")
        XCTAssertEqual(url.host, "extract")
        let query = try XCTUnwrap(url.query)
        XCTAssertFalse(query.contains("+"))
        XCTAssertFalse(query.contains(" "))
        XCTAssertEqual(query.components(separatedBy: "&").count, 2)
        let values = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.map(\.value)
        XCTAssertEqual(values, [path, "/tmp/x"])
    }

    func testRejectsRelativeOrEmpty() {
        XCTAssertNil(HandOffURL.make(.compress, paths: []))
        XCTAssertNil(HandOffURL.make(.compress, paths: ["relative/path"]))
    }
}

final class PreviewHTMLTests: XCTestCase {
    func testTreeEscapingAndLimits() {
        let entries = [
            ArchiveEntry(path: "top/<b>.txt", isDirectory: false, size: 2048),
            ArchiveEntry(path: "top/sub/deep.txt", isDirectory: false, size: 1),
            ArchiveEntry(path: "z.txt", isDirectory: false, size: 1),
        ]
        let html = PreviewHTML.render(
            fileName: "x&y.zip", archiveSize: 100,
            listing: .success(.init(entries: entries, unsafeCount: 1)))
        XCTAssertTrue(html.contains("x&amp;y.zip"))
        XCTAssertTrue(html.contains("&lt;b&gt;.txt"))
        XCTAssertFalse(html.contains("<b>.txt"))
        XCTAssertTrue(html.contains("3 files"))
        XCTAssertTrue(html.contains("2 folders"))
        XCTAssertTrue(html.contains("unsafe paths"))
        XCTAssertTrue(html.contains("prefers-color-scheme: dark"))
        // Folders first, then files, children indented under their folder.
        let top = html.range(of: ">top/<")!.lowerBound
        let sub = html.range(of: ">sub/<")!.lowerBound
        let z = html.range(of: ">z.txt<")!.lowerBound
        XCTAssertLessThan(top, sub)
        XCTAssertLessThan(sub, z)

        let limited = PreviewHTML.render(fileName: "x.zip", archiveSize: nil,
                                         listing: .success(.init(entries: entries, unsafeCount: 0)), maxRows: 2)
        XCTAssertTrue(limited.contains("3 more items not shown"))
    }

    func testErrorMessage() {
        let html = PreviewHTML.render(fileName: "e.7z", archiveSize: 1, listing: .failure(.encrypted))
        XCTAssertTrue(html.contains("encrypted"))
    }
}
