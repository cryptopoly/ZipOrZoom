import XCTest
@testable import ZipOrZoom

final class PathSanitizerTests: XCTestCase {
    func testRejectsTraversalHiddenBehindWhitespace() {
        XCTAssertFalse(PathSanitizer.isSafe(" ../evil"))
        XCTAssertFalse(PathSanitizer.isSafe("a/ .. /b"))
        XCTAssertFalse(PathSanitizer.isSafe("../evil"))
        XCTAssertFalse(PathSanitizer.isSafe("/abs/evil"))
        XCTAssertFalse(PathSanitizer.isSafe("a/../../evil"))
    }

    func testAcceptsOrdinaryNames() {
        XCTAssertTrue(PathSanitizer.isSafe("a.txt"))
        XCTAssertTrue(PathSanitizer.isSafe("  two  spaces.txt"))
        XCTAssertTrue(PathSanitizer.isSafe("dir/..hidden"))
        XCTAssertTrue(PathSanitizer.isSafe("-C/abs/dir"))
    }
}

final class ZipTests: EngineTestCase {

    func testListingKeepsExactAndUnicodeNames() async throws {
        let src = try dir("src")
        let names = ["a.txt", "  two  spaces.txt", "héllo wörld.txt", "日本語 ファイル.txt", "it's \"quoted\".txt"]
        for name in names { try makeFile("src/\(name)") }
        let zip = tmp.appendingPathComponent("u.zip")
        try sh("/usr/bin/zip", ["-q", zip.path, "--"] + names, cwd: src)

        let items = try await ArchiveService.listContents(of: zip)
        XCTAssertEqual(paths(items), names.sorted())
        XCTAssertEqual(items.first { $0.path == "a.txt" }?.name, "a.txt")
    }

    /// Fallback listing when 7zz is not installed. macOS unzip still turns
    /// UTF-8 bytes 0x80-0x9F into "?" (NFD accents as written by macOS, most
    /// CJK), so only NFC Latin names are expected to survive here.
    func testUnzipListingKeepsExactNames() async throws {
        let names = ["a.txt", "  two  spaces.txt", "café wörld.txt", "dir/x y.txt"]
        let zip = tmp.appendingPathComponent("u.zip")
        try craft("zip", zip, names)

        let items = try await ZipHandler.listContentsWithUnzip(of: zip)
        XCTAssertEqual(paths(items), names.sorted())
        XCTAssertEqual(items.first { $0.path == "dir/x y.txt" }?.name, "x y.txt")
    }

    func testLeadingSpaceTraversalIsRejected() async throws {
        let zip = tmp.appendingPathComponent("evil.zip")
        try craft("zip", zip, ["ok.txt", " ../evil.txt"])
        let viaUnzip = try await ZipHandler.listContentsWithUnzip(of: zip)
        XCTAssertEqual(paths(viaUnzip), [" ../evil.txt", "ok.txt"])
        XCTAssertEqual(PathSanitizer.sanitize(viaUnzip).map(\.path), ["ok.txt"])
        do {
            _ = try await ArchiveService.listContents(of: zip)
            XCTFail("expected unsafe path rejection")
        } catch ArchiveError.listingFailed(let msg) {
            XCTAssertTrue(msg.contains("unsafe"), msg)
        }
    }

    func testZipSlipIsBlocked() async throws {
        let zip = tmp.appendingPathComponent("slip.zip")
        try craft("zip", zip, ["ok.txt", "../slipped.txt"])
        let out = try dir("out")
        do {
            try await ArchiveService.extract(url: zip, options: ExtractOptions(destinationURL: out))
            XCTFail("expected rejection")
        } catch {}
        XCTAssertFalse(FileManager.default.fileExists(atPath: tmp.appendingPathComponent("slipped.txt").path))
    }

    func testSymlinkEscapeIsBlocked() async throws {
        let outside = try dir("outside")
        let zip = tmp.appendingPathComponent("link.zip")
        try craft("zip", zip, ["link=>\(outside.path)", "link/evil.txt"])
        let out = try dir("out")
        try? await ArchiveService.extract(url: zip, options: ExtractOptions(destinationURL: out))
        XCTAssertFalse(FileManager.default.fileExists(atPath: outside.appendingPathComponent("evil.txt").path))
    }

    func testSelectedExtractionTreatsGlobCharactersLiterally() async throws {
        let src = try dir("src")
        let names = ["f[1].txt", "f?.txt", "fa.txt", "f*.txt", "fbb.txt", "-dash.txt"]
        for name in names { try makeFile("src/\(name)", name) }
        let zip = tmp.appendingPathComponent("g.zip")
        try sh("/usr/bin/zip", ["-q", zip.path, "--"] + names, cwd: src)

        let out = try dir("out")
        try await ArchiveService.extract(url: zip, options: ExtractOptions(
            destinationURL: out, selectedPaths: ["f[1].txt", "f?.txt", "f*.txt", "-dash.txt"]))
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: out.path).sorted(),
                       ["-dash.txt", "f*.txt", "f?.txt", "f[1].txt"])
    }

    func testDeleteEntryWithWildcardNameDeletesOnlyThatEntry() async throws {
        let src = try dir("src")
        let names = ["file?.txt", "file1.txt", "file2.txt"]
        for name in names { try makeFile("src/\(name)") }
        let zip = tmp.appendingPathComponent("del.zip")
        try sh("/usr/bin/zip", ["-q", zip.path, "--"] + names, cwd: src)

        try await ZipHandler.deleteEntries(from: zip, paths: ["file?.txt"])
        let items = try await ArchiveService.listContents(of: zip)
        XCTAssertEqual(paths(items), ["file1.txt", "file2.txt"])
    }

    func testEncryptedZipUsesAES256AndRoundTrips() async throws {
        let sevenZip = try requireTool("7zz")
        let src = try dir("src")
        try makeFile("src/secret file.txt", "top secret")
        let zip = tmp.appendingPathComponent("enc.zip")
        var options = CreateArchiveOptions()
        options.format = .zip
        options.password = "p a\"ss' -word"
        try await ArchiveService.createArchive(at: zip, from: [src.appendingPathComponent("secret file.txt")], options: options)

        let info = try sh(sevenZip.path, ["l", "-slt", "-pX", "--", zip.path])
        XCTAssertTrue(info.contains("AES-256"), "not AES-256:\n\(info)")
        XCTAssertFalse(info.contains("ZipCrypto"))

        let out = try dir("out")
        try await ArchiveService.extract(url: zip, options: ExtractOptions(destinationURL: out, password: options.password))
        XCTAssertEqual(try String(contentsOf: out.appendingPathComponent("secret file.txt"), encoding: .utf8), "top secret")

        let test = try await ArchiveService.testArchive(at: zip, password: options.password)
        XCTAssertTrue(test.success, test.output)

        do {
            try await ArchiveService.extract(url: zip, options: ExtractOptions(destinationURL: try dir("bad"), password: "wrong"))
            XCTFail("expected incorrectPassword")
        } catch ArchiveError.incorrectPassword {}
    }

    func testPlainRoundTripWithQuotesAndSpaces() async throws {
        let src = try dir("my \"src\"")
        try makeFile("my \"src\"/sub dir/it's \"x\".txt", "hello")
        let zip = tmp.appendingPathComponent("rt.zip")
        try await ArchiveService.createArchive(at: zip, from: [src], options: CreateArchiveOptions())
        let out = try dir("out")
        try await ArchiveService.extract(url: zip, options: ExtractOptions(destinationURL: out))
        XCTAssertEqual(try String(contentsOf: out.appendingPathComponent("my \"src\"/sub dir/it's \"x\".txt"), encoding: .utf8), "hello")
    }
}
