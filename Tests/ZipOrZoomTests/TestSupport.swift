import XCTest
@testable import ZipOrZoom

/// Shared helpers for engine tests. Tests run against the real CLI tools
/// installed on this Mac and skip (with a message) when a tool is missing.
class EngineTestCase: XCTestCase {
    var tmp: URL!

    override func setUpWithError() throws {
        tmp = FileManager.default.temporaryDirectory
            .appendingPathComponent("ZipOrZoomTests-\(UUID().uuidString)", isDirectory: true)
            .resolvingSymlinksInPath()
        try FileManager.default.createDirectory(at: tmp, withIntermediateDirectories: true)
        tmp = tmp.resolvingSymlinksInPath()
    }

    override func tearDownWithError() throws {
        if let tmp { try? FileManager.default.removeItem(at: tmp) }
    }

    func requireTool(_ name: String) throws -> URL {
        guard let url = ProcessRunner.findTool(name) else {
            throw XCTSkip("\(name) not installed (looked in /usr/bin, /usr/local/bin, /opt/homebrew/bin)")
        }
        return url
    }

    @discardableResult
    func makeFile(_ relative: String, _ contents: String = "x", in dir: URL? = nil) throws -> URL {
        let url = (dir ?? tmp).appendingPathComponent(relative)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(contents.utf8).write(to: url)
        return url
    }

    @discardableResult
    func makeRandomFile(_ relative: String, bytes: Int) throws -> URL {
        var data = Data(count: bytes)
        data.withUnsafeMutableBytes { buf in
            arc4random_buf(buf.baseAddress!, bytes)
        }
        let url = tmp.appendingPathComponent(relative)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url)
        return url
    }

    func dir(_ name: String) throws -> URL {
        let url = tmp.appendingPathComponent(name, isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    /// Runs a shell-free tool invocation synchronously for fixture setup.
    @discardableResult
    func sh(_ tool: String, _ args: [String], cwd: URL? = nil) throws -> String {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: tool)
        p.arguments = args
        if let cwd { p.currentDirectoryURL = cwd }
        let out = Pipe()
        p.standardOutput = out
        p.standardError = out
        p.standardInput = FileHandle.nullDevice
        try p.run()
        let data = out.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        let text = String(decoding: data, as: UTF8.self)
        guard p.terminationStatus == 0 else {
            throw NSError(domain: "fixture", code: Int(p.terminationStatus),
                          userInfo: [NSLocalizedDescriptionKey: "\(tool) \(args) failed: \(text)"])
        }
        return text
    }

    /// Builds crafted archives via Tests/ZipOrZoomTests/Fixtures/make_fixture.py.
    func craft(_ kind: String, _ output: URL, _ extra: [String] = []) throws {
        let script = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent()
            .appendingPathComponent("Fixtures/make_fixture.py")
        guard FileManager.default.fileExists(atPath: "/usr/bin/python3") else {
            throw XCTSkip("python3 not available for crafting fixtures")
        }
        try sh("/usr/bin/python3", ["-I", script.path, kind, output.path] + extra)
    }

    /// Fails (instead of hanging forever) when an async operation does not
    /// finish within `seconds`. A stuck operation is leaked, not awaited.
    func within<T: Sendable>(
        _ seconds: TimeInterval,
        file: StaticString = #filePath, line: UInt = #line,
        _ operation: @escaping @Sendable () async throws -> T
    ) async throws -> T {
        let box = ResultBox<T>()
        let done = expectation(description: "operation finished")
        Task {
            do { box.set(.success(try await operation())) } catch { box.set(.failure(error)) }
            done.fulfill()
        }
        await fulfillment(of: [done], timeout: seconds)
        guard let result = box.get() else {
            XCTFail("operation did not finish within \(seconds)s", file: file, line: line)
            throw CancellationError()
        }
        return try result.get()
    }

    func paths(_ items: [ArchiveItem]) -> [String] {
        items.filter { !$0.isDirectory }.map(\.path).sorted()
    }
}

final class ResultBox<T>: @unchecked Sendable {
    private let lock = NSLock()
    private var value: Result<T, Error>?
    func set(_ v: Result<T, Error>) { lock.lock(); value = v; lock.unlock() }
    func get() -> Result<T, Error>? { lock.lock(); defer { lock.unlock() }; return value }
}
