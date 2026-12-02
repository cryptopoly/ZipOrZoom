import XCTest
@testable import ArchiveListing

/// Runs the real 7zz: the bundled one from electron-app/vendor (npm run
/// fetch:7zip), else ZOZ_7ZZ, else Homebrew. Skips when none is present.
final class ArchiveListerTests: XCTestCase {
    var tmp: URL!
    var sevenZip: URL!

    override func setUpWithError() throws {
        tmp = FileManager.default.temporaryDirectory
            .appendingPathComponent("ArchiveListingTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tmp, withIntermediateDirectories: true)
        tmp = tmp.resolvingSymlinksInPath()
        sevenZip = try XCTUnwrap(Self.findSevenZip(), "no 7zz", file: #filePath, line: #line)
    }

    override func tearDownWithError() throws {
        if let tmp { try? FileManager.default.removeItem(at: tmp) }
    }

    static func findSevenZip() -> URL? {
        #if arch(arm64)
        let arch = "arm64"
        #else
        let arch = "x64"
        #endif
        let repo = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        let candidates = [
            ProcessInfo.processInfo.environment["ZOZ_7ZZ"],
            repo.appendingPathComponent("electron-app/vendor/7zip/darwin-\(arch)/7zz").path,
            "/opt/homebrew/bin/7zz",
            "/usr/local/bin/7zz",
        ].compactMap { $0 }
        return candidates.first { FileManager.default.isExecutableFile(atPath: $0) }.map(URL.init(fileURLWithPath:))
    }

    override func invokeTest() {
        if Self.findSevenZip() == nil {
            print("skipping \(name): 7zz not found")
            return
        }
        super.invokeTest()
    }

    @discardableResult
    private func makeFile(_ relative: String, _ contents: String = "x") throws -> URL {
        let url = tmp.appendingPathComponent(relative)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(contents.utf8).write(to: url)
        return url
    }

    private func run(_ tool: String, _ args: [String], cwd: URL? = nil, env: [String: String]? = nil) throws {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: tool)
        p.arguments = args
        p.currentDirectoryURL = cwd
        if let env { p.environment = ProcessInfo.processInfo.environment.merging(env) { $1 } }
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        p.standardInput = FileHandle.nullDevice
        try p.run()
        p.waitUntilExit()
        XCTAssertEqual(p.terminationStatus, 0, "\(tool) \(args)")
    }

    private func sourceTree() throws -> URL {
        try makeFile("src/a.txt", "hello")
        try makeFile("src/dir/b c.txt", "there")
        return tmp.appendingPathComponent("src")
    }

    private func paths(_ result: Result<SevenZipListing.Parsed, ListingError>) throws -> [String] {
        try result.get().entries.filter { !$0.isDirectory }.map(\.path).sorted()
    }

    func testListsSevenZipAndZipWithDirectories() throws {
        let src = try sourceTree()
        let sevenZ = tmp.appendingPathComponent("t.7z")
        try run(sevenZip.path, ["a", "-bd", "-spd", "--", sevenZ.path, "a.txt", "dir"], cwd: src)
        let zip = tmp.appendingPathComponent("t.zip")
        try run("/usr/bin/zip", ["-qr", zip.path, "a.txt", "dir"], cwd: src)

        for archive in [sevenZ, zip] {
            let result = ArchiveLister.list(archive, sevenZip: sevenZip)
            XCTAssertEqual(try paths(result), ["a.txt", "dir/b c.txt"], archive.lastPathComponent)
            XCTAssertEqual(try result.get().entries.first { $0.path == "dir" }?.isDirectory, true)
            XCTAssertEqual(try result.get().entries.first { $0.path == "a.txt" }?.size, 5)
        }
    }

    func testListsTarAndCompressedTars() throws {
        let src = try sourceTree()
        let variants: [(String, [String])] = [
            ("t.tar", []), ("t.tar.gz", ["-z"]), ("t.tgz", ["-z"]), ("t.tar.bz2", ["-j"]),
            ("t.tar.xz", ["-J"]), ("t.tar.zst", ["--zstd"]),
        ]
        // bsdtar runs an external zstd for --zstd.
        let hasZstd = ["/opt/homebrew/bin/zstd", "/usr/local/bin/zstd", "/usr/bin/zstd"]
            .contains { FileManager.default.isExecutableFile(atPath: $0) }
        for (name, flag) in variants {
            if flag == ["--zstd"] && !hasZstd { print("skipping t.tar.zst: zstd not installed"); continue }
            let archive = tmp.appendingPathComponent(name)
            try run("/usr/bin/tar", ["-c"] + flag + ["-f", archive.path, "a.txt", "dir"], cwd: src,
                    env: ["COPYFILE_DISABLE": "1"])
            XCTAssertEqual(try paths(ArchiveLister.list(archive, sevenZip: sevenZip)), ["a.txt", "dir/b c.txt"], name)
        }
    }

    func testEncryptedHeadersReportEncrypted() throws {
        let src = try sourceTree()
        let archive = tmp.appendingPathComponent("e.7z")
        try run(sevenZip.path, ["a", "-bd", "-pX", "-mhe=on", "--", archive.path, "a.txt"], cwd: src)
        XCTAssertEqual(ArchiveLister.list(archive, sevenZip: sevenZip).failureValue, .encrypted)
    }

    func testLargeListingDoesNotDeadlock() throws {
        for i in 0..<1500 { try makeFile("many/file-\(i)-with-a-reasonably-long-name.txt", "\(i)") }
        let zip = tmp.appendingPathComponent("many.zip")
        try run("/usr/bin/zip", ["-q", "-r", zip.path, "many"], cwd: tmp)
        let start = Date()
        let result = ArchiveLister.list(zip, sevenZip: sevenZip)
        XCTAssertEqual(try result.get().entries.filter { !$0.isDirectory }.count, 1500)
        XCTAssertLessThan(Date().timeIntervalSince(start), 5)

        let capped = ArchiveLister.list(zip, sevenZip: sevenZip, limits: ListingLimits(maxOutputBytes: 10_000))
        XCTAssertEqual(capped.failureValue, .outputTooLarge)
    }

    func testHangingToolIsKilledAtTimeout() throws {
        let fake = try makeFile("fake7zz", "#!/bin/sh\nexec /bin/sleep 30\n")
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: fake.path)
        let archive = try makeFile("x.zip")
        let start = Date()
        let result = ArchiveLister.list(archive, sevenZip: fake, limits: ListingLimits(timeout: 0.5))
        XCTAssertEqual(result.failureValue, .timedOut)
        XCTAssertLessThan(Date().timeIntervalSince(start), 5)
    }

    func testOversizedCompressedTarIsNotDecompressed() throws {
        let archive = try makeFile("big.tar.gz", String(repeating: "x", count: 2000))
        let result = ArchiveLister.list(archive, sevenZip: sevenZip, limits: ListingLimits(maxCompressedTarBytes: 1000))
        XCTAssertEqual(result.failureValue, .tooLargeToPreview)
    }

    func testUnsupportedAndMissingTool() throws {
        let text = try makeFile("notes.txt")
        XCTAssertEqual(ArchiveLister.list(text, sevenZip: sevenZip).failureValue, .unsupportedFormat)
        let zip = try makeFile("x.zip")
        XCTAssertEqual(ArchiveLister.list(zip, sevenZip: tmp.appendingPathComponent("nope")).failureValue, .toolMissing)
        if case .failed = ArchiveLister.list(zip, sevenZip: sevenZip).failureValue {} else {
            XCTFail("a corrupt zip should fail to list")
        }
    }
}

private extension Result {
    var failureValue: Failure? {
        if case .failure(let error) = self { return error }
        return nil
    }
}
