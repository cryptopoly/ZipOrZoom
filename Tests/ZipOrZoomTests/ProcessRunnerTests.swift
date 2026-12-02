import XCTest
@testable import ZipOrZoom

final class ProcessRunnerTests: EngineTestCase {
    private let sh = URL(fileURLWithPath: "/bin/sh")

    /// More than the 64 KB pipe buffer on both streams at once.
    func testLargeStdoutAndStderrDoNotDeadlock() async throws {
        let script = "head -c 300000 /dev/zero | tr '\\0' a; head -c 250000 /dev/zero | tr '\\0' b 1>&2"
        let sh = self.sh
        let result = try await within(10) {
            try await ProcessRunner.run(executableURL: sh, arguments: ["-c", script])
        }
        XCTAssertTrue(result.succeeded)
        XCTAssertEqual(result.stdout.count, 300_000)
        XCTAssertEqual(result.stderr.count, 250_000)
    }

    func testRunRawLargeOutput() async throws {
        let sh = self.sh
        let result = try await within(10) {
            try await ProcessRunner.runRaw(executableURL: sh, arguments: ["-c", "head -c 500000 /dev/urandom"])
        }
        XCTAssertEqual(result.stdoutData.count, 500_000)
    }

    func testStdinVariantLargeOutput() async throws {
        let sh = self.sh
        let input = Data(repeating: 0x41, count: 200_000)
        let result = try await within(10) {
            try await ProcessRunner.run(executableURL: sh, arguments: ["-c", "cat; head -c 100000 /dev/zero 1>&2"],
                                        stdinData: input)
        }
        XCTAssertEqual(result.stdout.count, 200_000)
        XCTAssertEqual(result.stderr.count, 100_000)
    }

    func testStdinIsClosedByDefault() async throws {
        // A child that reads stdin must see EOF, not block (7zz password prompt).
        let sh = self.sh
        let result = try await within(5) {
            try await ProcessRunner.run(executableURL: sh, arguments: ["-c", "cat; echo done"])
        }
        XCTAssertEqual(result.stdout, "done\n")
    }

    func testStreamsStdoutToFile() async throws {
        let out = tmp.appendingPathComponent("big.bin")
        let sh = self.sh
        let result = try await within(10) {
            try await ProcessRunner.runToFile(executableURL: sh, arguments: ["-c", "head -c 3000000 /dev/urandom"],
                                              outputURL: out)
        }
        XCTAssertTrue(result.succeeded)
        let size = try FileManager.default.attributesOfItem(atPath: out.path)[.size] as? Int
        XCTAssertEqual(size, 3_000_000)
    }

    func testTimeoutEscalatesToSigkill() async throws {
        // The child ignores SIGTERM, so only SIGKILL can stop it.
        let sh = self.sh
        let start = Date()
        let result = try await within(10) {
            try await ProcessRunner.run(executableURL: sh, arguments: ["-c", "trap '' TERM; sleep 30"], timeout: 0.5)
        }
        XCTAssertFalse(result.succeeded)
        XCTAssertLessThan(Date().timeIntervalSince(start), 8)
    }

    func testCancellationTerminatesProcessTree() async throws {
        let pidFile = tmp.appendingPathComponent("child.pid")
        let sh = self.sh
        // The grandchild (sleep) holds the pipes open; it must be killed too.
        let task = Task {
            try await ProcessRunner.run(executableURL: sh,
                                        arguments: ["-c", "sleep 30 & echo $! > '\(pidFile.path)'; wait"])
        }
        for _ in 0..<50 where !FileManager.default.fileExists(atPath: pidFile.path) {
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        try await Task.sleep(nanoseconds: 100_000_000)
        let start = Date()
        task.cancel()
        let outcome = try await within(8) { await task.result }
        XCTAssertLessThan(Date().timeIntervalSince(start), 6)
        guard case .failure(let error) = outcome else { return XCTFail("expected cancellation error") }
        XCTAssertTrue(error is CancellationError, "got \(error)")

        let pidText = try String(contentsOf: pidFile, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
        let pid = try XCTUnwrap(pid_t(pidText))
        XCTAssertNotEqual(kill(pid, 0), 0, "grandchild \(pid) still running")
    }

    func testAlreadyCancelledTaskDoesNotLaunch() async throws {
        let marker = tmp.appendingPathComponent("ran")
        let task = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            return try await ProcessRunner.run(executableURL: URL(fileURLWithPath: "/usr/bin/touch"),
                                               arguments: [marker.path])
        }
        let outcome = await task.result
        guard case .failure(let error) = outcome else { return XCTFail("expected cancellation") }
        XCTAssertTrue(error is CancellationError)
        XCTAssertFalse(FileManager.default.fileExists(atPath: marker.path))
    }
}
