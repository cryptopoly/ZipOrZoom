import XCTest
@testable import ZipOrZoom

final class TarTests: EngineTestCase {

    func testSelectedTarEntryNamedLikeAnOptionCannotRedirectExtraction() async throws {
        let outside = try dir("outside")
        let tar = tmp.appendingPathComponent("evil.tar")
        let trick = "-C" + outside.path
        try craft("tar", tar, ["a.txt", trick])

        let out = try dir("out")
        try? await ArchiveService.extract(url: tar, options: ExtractOptions(destinationURL: out, selectedPaths: [trick, "a.txt"]))
        XCTAssertFalse(FileManager.default.fileExists(atPath: outside.appendingPathComponent("a.txt").path),
                       "-C entry name redirected extraction outside the destination")
        XCTAssertTrue(FileManager.default.fileExists(atPath: out.appendingPathComponent("a.txt").path))
    }

    func testTarSlipAndSymlinkEscapeAreBlocked() async throws {
        let outside = try dir("outside")
        let slip = tmp.appendingPathComponent("slip.tar")
        try craft("tar", slip, ["../slipped.txt"])
        do {
            _ = try await ArchiveService.listContents(of: slip)
            XCTFail("expected unsafe path rejection")
        } catch {}

        let link = tmp.appendingPathComponent("link.tar")
        try craft("tar", link, ["link=>\(outside.path)", "link/evil.txt"])
        try? await ArchiveService.extract(url: link, options: ExtractOptions(destinationURL: try dir("out")))
        XCTAssertFalse(FileManager.default.fileExists(atPath: outside.appendingPathComponent("evil.txt").path))
    }

    func testExternalCompressorTarRoundTrips() async throws {
        let src = try dir("src")
        try makeFile("src/one.txt", "one")
        try makeFile("src/sub dir/two.txt", "two")
        try makeRandomFile("src/blob.bin", bytes: 300_000)

        var tested = 0
        for (format, tool) in [(ArchiveFormat.tarZst, "zstd"), (.tarLz4, "lz4"), (.tarBr, "brotli")] {
            guard ProcessRunner.findTool(tool) != nil else { print("skip \(format): \(tool) not installed"); continue }
            tested += 1
            let archive = tmp.appendingPathComponent("t.\(format.primaryExtension)")
            var options = CreateArchiveOptions()
            options.format = format
            try await ArchiveService.createArchive(at: archive, from: [src], options: options)

            let items = try await within(20) { try await ArchiveService.listContents(of: archive) }
            XCTAssertEqual(paths(items), ["src/blob.bin", "src/one.txt", "src/sub dir/two.txt"], "\(format)")

            let test = try await ArchiveService.testArchive(at: archive)
            XCTAssertTrue(test.success, "\(format): \(test.output)")

            let out = try dir("out-\(tool)")
            try await ArchiveService.extract(url: archive, options: ExtractOptions(destinationURL: out))
            XCTAssertEqual(try String(contentsOf: out.appendingPathComponent("src/sub dir/two.txt"), encoding: .utf8), "two")
            XCTAssertEqual(try Data(contentsOf: out.appendingPathComponent("src/blob.bin")),
                           try Data(contentsOf: src.appendingPathComponent("blob.bin")))
        }
        if tested == 0 { throw XCTSkip("none of zstd, lz4, brotli installed") }
    }
}

/// Operands starting with "-" and sources from different folders, per format.
final class SourceOperandTests: EngineTestCase {

    private func formats() -> [ArchiveFormat] {
        var list: [ArchiveFormat] = [.zip, .tar, .tarGz]
        if ProcessRunner.findTool("7zz") != nil || ProcessRunner.findTool("7z") != nil { list.append(.sevenZip) }
        if ProcessRunner.findTool("zstd") != nil { list.append(.tarZst) }
        if RarHandler.isRarCreationAvailable { list.append(.rar) }
        return list
    }

    private func create(_ format: ArchiveFormat, _ sources: [URL], name: String) async throws -> URL {
        let archive = tmp.appendingPathComponent("\(name).\(format.primaryExtension)")
        var options = CreateArchiveOptions()
        options.format = format
        try await ArchiveService.createArchive(at: archive, from: sources, options: options)
        return archive
    }

    func testDashNamedSourcesAndSelectionsAreOperands() async throws {
        let src = try dir("src")
        try makeFile("src/notes.txt", "keep")
        try makeFile("src/-dash.txt", "dash")
        for format in formats() {
            let archive = try await create(format, [src.appendingPathComponent("notes.txt"), src.appendingPathComponent("-dash.txt")],
                                           name: "dash")
            XCTAssertTrue(FileManager.default.fileExists(atPath: src.appendingPathComponent("notes.txt").path), "\(format)")
            let items = try await ArchiveService.listContents(of: archive)
            XCTAssertEqual(paths(items), ["-dash.txt", "notes.txt"], "\(format)")

            let out = try dir("out-\(format.rawValue)")
            try await ArchiveService.extract(url: archive, options: ExtractOptions(destinationURL: out, selectedPaths: ["-dash.txt"]))
            XCTAssertEqual(try? String(contentsOf: out.appendingPathComponent("-dash.txt"), encoding: .utf8), "dash", "\(format)")
            XCTAssertFalse(FileManager.default.fileExists(atPath: out.appendingPathComponent("notes.txt").path), "\(format)")
        }
    }

    func testSourcesFromDifferentFoldersAreAllArchived() async throws {
        let a = try makeFile("one/a.txt", "1")
        let b = try makeFile("two/b.txt", "2")
        let sameName = try makeFile("two/deeper/a.txt", "3")
        for format in formats() {
            let archive = try await create(format, [a, b, sameName], name: "mixed")
            let items = try await ArchiveService.listContents(of: archive)
            XCTAssertEqual(paths(items), ["one/a.txt", "two/b.txt", "two/deeper/a.txt"], "\(format)")
        }
    }

    func testSameFolderSourcesKeepFlatNames() async throws {
        let a = try makeFile("src/a.txt")
        let d = try makeFile("src/d/b.txt")
        for format in formats() {
            let archive = try await create(format, [a, d.deletingLastPathComponent()], name: "flat")
            let items = try await ArchiveService.listContents(of: archive)
            XCTAssertEqual(paths(items), ["a.txt", "d/b.txt"], "\(format)")
        }
    }

    func testZipSourceWithWildcardNameAddsOnlyThatFile() async throws {
        let q = try makeFile("src/f?.txt")
        try makeFile("src/fa.txt")
        let archive = try await create(.zip, [q], name: "wild")
        let items = try await ArchiveService.listContents(of: archive)
        XCTAssertEqual(paths(items), ["f?.txt"])
    }
}
