import XCTest
@testable import ZipOrZoom

final class SevenZipTests: EngineTestCase {
    var sevenZip: URL!

    override func setUpWithError() throws {
        try super.setUpWithError()
        sevenZip = try requireTool("7zz")
    }

    private func make7z(_ name: String, from relatives: [String], in base: URL, password: String? = nil) throws -> URL {
        let out = tmp.appendingPathComponent(name)
        var args = ["a", "-bd", "-spd"]
        if let password { args += ["-p\(password)", "-mhe=on"] }
        try sh(sevenZip.path, args + ["--", out.path] + relatives, cwd: base)
        return out
    }

    func testListingSkipsHeaderAndDetectsDirectories() async throws {
        let src = try dir("src")
        try makeFile("src/a.txt")
        try makeFile("src/dir/b c.txt")
        let archive = try make7z("t.7z", from: ["a.txt", "dir"], in: src)

        let items = try await ArchiveService.listContents(of: archive)
        XCTAssertEqual(paths(items), ["a.txt", "dir/b c.txt"])
        let dirItem = try XCTUnwrap(items.first { $0.name == "dir" })
        XCTAssertTrue(dirItem.isDirectory)
        XCTAssertEqual(dirItem.path, "dir/")
        XCTAssertNotNil(items.first { $0.path == "a.txt" }?.modificationDate)
    }

    func testEncryptedHeadersWithoutPasswordAsksForPassword() async throws {
        let src = try dir("src")
        try makeFile("src/secret.txt")
        let archive = try make7z("e.7z", from: ["secret.txt"], in: src, password: "pw")

        do {
            _ = try await within(10) { try await ArchiveService.listContents(of: archive) }
            XCTFail("expected passwordRequired")
        } catch ArchiveError.passwordRequired {
        } catch { XCTFail("expected passwordRequired, got \(error)") }

        do {
            _ = try await within(10) { try await ArchiveService.listContents(of: archive, password: "nope") }
            XCTFail("expected incorrectPassword")
        } catch ArchiveError.incorrectPassword {
        } catch { XCTFail("expected incorrectPassword, got \(error)") }

        let items = try await ArchiveService.listContents(of: archive, password: "pw")
        XCTAssertEqual(paths(items), ["secret.txt"])
    }

    func testRoundTripWithQuotesSpacesAndPassword() async throws {
        let src = try dir("my \"src\"")
        try makeFile("my \"src\"/it's a \"file\".txt", "hello")
        let archive = tmp.appendingPathComponent("rt.7z")
        var options = CreateArchiveOptions()
        options.format = .sevenZip
        options.password = "p a\"ss' -word"
        try await ArchiveService.createArchive(at: archive, from: [src], options: options)

        let out = try dir("out")
        try await ArchiveService.extract(url: archive, options: ExtractOptions(destinationURL: out, password: options.password))
        let extracted = out.appendingPathComponent("my \"src\"/it's a \"file\".txt")
        XCTAssertEqual(try String(contentsOf: extracted, encoding: .utf8), "hello")
    }

    func testDashNamedSourcesAreOperandsNotSwitches() async throws {
        let src = try dir("src")
        try makeFile("src/notes.txt", "keep me")
        try makeFile("src/-sdel", "dash")
        let archive = tmp.appendingPathComponent("d.7z")
        var options = CreateArchiveOptions()
        options.format = .sevenZip
        try await ArchiveService.createArchive(
            at: archive,
            from: [src.appendingPathComponent("notes.txt"), src.appendingPathComponent("-sdel")],
            options: options)

        XCTAssertTrue(FileManager.default.fileExists(atPath: src.appendingPathComponent("notes.txt").path),
                      "source deleted: -sdel was read as a switch")
        let items = try await ArchiveService.listContents(of: archive)
        XCTAssertEqual(paths(items), ["-sdel", "notes.txt"])

        let out = try dir("out")
        try await ArchiveService.extract(url: archive, options: ExtractOptions(destinationURL: out, selectedPaths: ["-sdel"]))
        XCTAssertEqual(try String(contentsOf: out.appendingPathComponent("-sdel"), encoding: .utf8), "dash")
        XCTAssertFalse(FileManager.default.fileExists(atPath: out.appendingPathComponent("notes.txt").path))
    }

    func testSelectedPathsAreLiteralNotWildcards() async throws {
        let src = try dir("src")
        for name in ["f?.txt", "fa.txt", "f[1].txt"] { try makeFile("src/\(name)") }
        let archive = try make7z("w.7z", from: ["f?.txt", "fa.txt", "f[1].txt"], in: src)
        let out = try dir("out")
        try await ArchiveService.extract(url: archive, options: ExtractOptions(destinationURL: out, selectedPaths: ["f?.txt"]))
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: out.path).sorted(), ["f?.txt"])
    }

    func testHashesAreAttributedPerFile() async throws {
        let a = try makeFile("one/a.txt", "first")
        let b = try makeFile("two/a.txt", "second, different")
        let missing = tmp.appendingPathComponent("missing.txt")

        let crc = try await HashChecksumService.computeHashes(for: [b, missing, a], algorithms: [.crc32])
        XCTAssertEqual(crc.first { $0.fileURL == a }?.hash, crc32Hex("first"))
        XCTAssertEqual(crc.first { $0.fileURL == b }?.hash, crc32Hex("second, different"))

        let sha = try await HashChecksumService.computeHashes(for: [a, b], algorithms: [.sha256])
        XCTAssertEqual(sha.first { $0.fileURL == a }?.hash.uppercased(), try HashChecksumService.sha256Native(for: a))
        XCTAssertEqual(sha.first { $0.fileURL == b }?.hash.uppercased(), try HashChecksumService.sha256Native(for: b))
    }

    private func crc32Hex(_ s: String) -> String {
        var crc: UInt32 = 0xFFFF_FFFF
        for byte in Array(s.utf8) {
            crc ^= UInt32(byte)
            for _ in 0..<8 { crc = (crc >> 1) ^ (0xEDB8_8320 & (0 &- (crc & 1))) }
        }
        return String(format: "%08X", ~crc)
    }
}
