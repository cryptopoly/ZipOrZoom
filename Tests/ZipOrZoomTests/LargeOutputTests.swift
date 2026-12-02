import XCTest
@testable import ZipOrZoom

/// Real-tool scenarios that produced >64 KB of output and hung the app.
final class LargeOutputTests: EngineTestCase {

    func testCompressAndDecompress2MBFile() async throws {
        for (format, tool) in [(ArchiveFormat.gz, "gzip"), (.bz2, "bzip2"), (.xz, "xz"), (.zst, "zstd"), (.lz4, "lz4")] {
            guard ProcessRunner.findTool(tool) != nil else {
                print("skip \(format): \(tool) not installed"); continue
            }
            let src = try makeRandomFile("\(tool)/payload.bin", bytes: 2_000_000)
            let original = try Data(contentsOf: src)
            let compressed = try await within(20) {
                try await StandaloneCompressorHandler.compress(fileURL: src, format: format, level: 1)
            }
            let out = try dir("\(tool)-out")
            try await within(20) {
                try await StandaloneCompressorHandler.decompress(archiveURL: compressed, format: format, to: out)
            }
            XCTAssertEqual(try Data(contentsOf: out.appendingPathComponent("payload.bin")), original, "\(format)")
        }
    }

    func testZipListingWith1500EntriesIsFast() async throws {
        let src = try dir("many")
        for i in 0..<1500 { try makeFile("many/file-\(i)-with-a-reasonably-long-name.txt", "\(i)") }
        let zip = tmp.appendingPathComponent("many.zip")
        try sh("/usr/bin/zip", ["-q", "-r", zip.path, "many"], cwd: tmp)
        _ = src

        let start = Date()
        let items = try await within(10) { try await ArchiveService.listContents(of: zip) }
        XCTAssertEqual(items.filter { !$0.isDirectory }.count, 1500)
        XCTAssertLessThan(Date().timeIntervalSince(start), 5)
    }

    func testTarGzWithLevelAndSplitJoin() async throws {
        try makeRandomFile("data/blob.bin", bytes: 1_500_000)
        let archive = tmp.appendingPathComponent("blob.tar.gz")
        var options = CreateArchiveOptions()
        options.format = .tarGz
        options.compressionLevel = 1  // non-default level => compress via runRaw path
        try await within(20) {
            try await ArchiveService.createArchive(at: archive, from: [self.tmp.appendingPathComponent("data")], options: options)
        }
        let parts = try await within(20) {
            try await SplitArchiveService.split(archiveURL: archive, chunkSizeBytes: 400_000)
        }
        XCTAssertGreaterThan(parts.count, 2)
        let joined = tmp.appendingPathComponent("joined.tar.gz")
        try await within(20) { try await SplitArchiveService.join(parts: parts, outputURL: joined) }
        XCTAssertEqual(try Data(contentsOf: joined), try Data(contentsOf: archive))
        let items = try await within(10) { try await ArchiveService.listContents(of: joined) }
        XCTAssertEqual(paths(items), ["data/blob.bin"])
    }
}
