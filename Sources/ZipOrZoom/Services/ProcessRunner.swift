import Foundation
import Darwin

struct ProcessResult {
    let exitCode: Int32
    let stdout: String
    let stderr: String
    var succeeded: Bool { exitCode == 0 }
}

struct RawProcessResult {
    let exitCode: Int32
    let stdoutData: Data
    let stderr: String
    var succeeded: Bool { exitCode == 0 }
}

/// Runs external tools. stdout and stderr are drained continuously while the
/// child runs (so output larger than the 64 KB pipe buffer cannot deadlock),
/// stdin is /dev/null unless data is supplied, timeouts escalate from SIGTERM
/// to SIGKILL, and cancelling the calling Task terminates the whole process tree.
enum ProcessRunner {
    /// Default timeout for external processes (5 minutes).
    static let defaultTimeout: TimeInterval = 300
    /// Time between SIGTERM and SIGKILL on timeout or cancellation.
    static let killGracePeriod: TimeInterval = 2

    static func run(
        executableURL: URL,
        arguments: [String],
        currentDirectoryURL: URL? = nil,
        environment: [String: String]? = nil,
        timeout: TimeInterval = ProcessRunner.defaultTimeout
    ) async throws -> ProcessResult {
        let raw = try await execute(executableURL: executableURL, arguments: arguments,
                                    currentDirectoryURL: currentDirectoryURL, environment: environment,
                                    stdinData: nil, stdoutFile: nil, timeout: timeout)
        return ProcessResult(exitCode: raw.exitCode, stdout: String(decoding: raw.stdoutData, as: UTF8.self), stderr: raw.stderr)
    }

    static func runRaw(
        executableURL: URL,
        arguments: [String],
        currentDirectoryURL: URL? = nil,
        timeout: TimeInterval = ProcessRunner.defaultTimeout
    ) async throws -> RawProcessResult {
        try await execute(executableURL: executableURL, arguments: arguments,
                          currentDirectoryURL: currentDirectoryURL, environment: nil,
                          stdinData: nil, stdoutFile: nil, timeout: timeout)
    }

    /// Run a process with data piped to stdin (used for ZIP comment via `zip -z`)
    static func run(
        executableURL: URL,
        arguments: [String],
        currentDirectoryURL: URL? = nil,
        environment: [String: String]? = nil,
        stdinData: Data,
        timeout: TimeInterval = ProcessRunner.defaultTimeout
    ) async throws -> ProcessResult {
        let raw = try await execute(executableURL: executableURL, arguments: arguments,
                                    currentDirectoryURL: currentDirectoryURL, environment: environment,
                                    stdinData: stdinData, stdoutFile: nil, timeout: timeout)
        return ProcessResult(exitCode: raw.exitCode, stdout: String(decoding: raw.stdoutData, as: UTF8.self), stderr: raw.stderr)
    }

    /// Stream the child's stdout straight into `outputURL` (created or truncated)
    /// instead of buffering it in memory. The partial file is removed if the
    /// process fails, is cancelled, or cannot be launched.
    static func runToFile(
        executableURL: URL,
        arguments: [String],
        outputURL: URL,
        currentDirectoryURL: URL? = nil,
        timeout: TimeInterval = ProcessRunner.defaultTimeout
    ) async throws -> ProcessResult {
        do {
            let raw = try await execute(executableURL: executableURL, arguments: arguments,
                                        currentDirectoryURL: currentDirectoryURL, environment: nil,
                                        stdinData: nil, stdoutFile: outputURL, timeout: timeout)
            if !raw.succeeded { try? FileManager.default.removeItem(at: outputURL) }
            return ProcessResult(exitCode: raw.exitCode, stdout: "", stderr: raw.stderr)
        } catch {
            try? FileManager.default.removeItem(at: outputURL)
            throw error
        }
    }

    // MARK: - Core

    private static func execute(
        executableURL: URL,
        arguments: [String],
        currentDirectoryURL: URL?,
        environment: [String: String]?,
        stdinData: Data?,
        stdoutFile: URL?,
        timeout: TimeInterval
    ) async throws -> RawProcessResult {
        try Task.checkCancellation()

        let process = Process()
        process.executableURL = executableURL
        process.arguments = arguments
        if let dir = currentDirectoryURL { process.currentDirectoryURL = dir }
        if let env = environment { process.environment = env }

        let stdinPipe = stdinData.map { _ in Pipe() }
        process.standardInput = stdinPipe ?? FileHandle.nullDevice

        let state = RunState()
        let stderrPipe = Pipe()
        process.standardError = stderrPipe
        var stdoutPipe: Pipe?
        var stdoutFileHandle: FileHandle?
        if let fileURL = stdoutFile {
            guard FileManager.default.createFile(atPath: fileURL.path, contents: nil),
                  let handle = FileHandle(forWritingAtPath: fileURL.path) else {
                throw CocoaError(.fileWriteUnknown, userInfo: [NSFilePathErrorKey: fileURL.path])
            }
            stdoutFileHandle = handle
            process.standardOutput = handle
        } else {
            let pipe = Pipe()
            stdoutPipe = pipe
            process.standardOutput = pipe
        }

        let drained = DispatchGroup()
        func drain(_ pipe: Pipe, into append: @escaping (Data) -> Void) {
            drained.enter()
            pipe.fileHandleForReading.readabilityHandler = { handle in
                let chunk = handle.availableData
                if chunk.isEmpty {
                    handle.readabilityHandler = nil
                    drained.leave()
                } else {
                    append(chunk)
                }
            }
        }
        if let stdoutPipe { drain(stdoutPipe) { state.appendStdout($0) } }
        drain(stderrPipe) { state.appendStderr($0) }

        let result: RawProcessResult = try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<RawProcessResult, Error>) in
                process.terminationHandler = { proc in
                    // Resume only after both streams reached EOF so no output is lost.
                    drained.notify(queue: .global()) {
                        try? stdoutFileHandle?.close()
                        let (out, err) = state.output()
                        var stderr = String(decoding: err, as: UTF8.self)
                        if state.timedOut {
                            stderr += "\nProcess timed out after \(Int(timeout)) seconds and was terminated."
                        }
                        continuation.resume(returning: RawProcessResult(
                            exitCode: proc.terminationStatus, stdoutData: out, stderr: stderr))
                    }
                }

                do {
                    try process.run()
                } catch {
                    stdoutPipe?.fileHandleForReading.readabilityHandler = nil
                    stderrPipe.fileHandleForReading.readabilityHandler = nil
                    try? stdoutFileHandle?.close()
                    continuation.resume(throwing: error)
                    return
                }

                state.launched(process)

                if let stdinPipe, let stdinData {
                    let writer = stdinPipe.fileHandleForWriting
                    // A child that exits early must not kill us with SIGPIPE.
                    _ = fcntl(writer.fileDescriptor, F_SETNOSIGPIPE, 1)
                    DispatchQueue.global().async {
                        try? writer.write(contentsOf: stdinData)
                        try? writer.close()
                    }
                }

                DispatchQueue.global().asyncAfter(deadline: .now() + timeout) {
                    if process.isRunning {
                        state.markTimedOut()
                        terminateTree(of: process)
                    }
                }
            }
        } onCancel: {
            state.cancel()
        }

        if state.wasCancelled { throw CancellationError() }
        return result
    }

    /// SIGTERM the process and all its descendants, then SIGKILL whatever is
    /// still alive after the grace period.
    static func terminateTree(of process: Process) {
        let root = process.processIdentifier
        guard root > 0 else { return }
        let targets = [root] + descendants(of: root)
        for pid in targets { kill(pid, SIGTERM) }
        DispatchQueue.global().asyncAfter(deadline: .now() + killGracePeriod) {
            let alive = process.isRunning ? [root] + descendants(of: root) : []
            for pid in Set(targets + alive) { kill(pid, SIGKILL) }
        }
    }

    private static func descendants(of pid: pid_t) -> [pid_t] {
        var buffer = [pid_t](repeating: 0, count: 512)
        let count = Int(proc_listchildpids(pid, &buffer, Int32(buffer.count * MemoryLayout<pid_t>.size)))
        guard count > 0 else { return [] }
        let children = buffer.prefix(min(count, buffer.count)).filter { $0 > 0 }
        return children + children.flatMap { descendants(of: $0) }
    }

    /// Find a tool in common paths.
    /// Only searches well-known system paths to prevent PATH injection.
    static func findTool(_ name: String) -> URL? {
        let paths = [
            "/usr/bin/\(name)",
            "/usr/local/bin/\(name)",
            "/opt/homebrew/bin/\(name)"
        ]
        for path in paths {
            if FileManager.default.fileExists(atPath: path) {
                return URL(fileURLWithPath: path)
            }
        }
        return nil
    }
}

// MARK: - Shared state for one run (thread-safe)

private final class RunState: @unchecked Sendable {
    private let lock = NSLock()
    private var stdout = Data()
    private var stderr = Data()
    private var process: Process?
    private var cancelled = false
    private var didTimeOut = false

    func appendStdout(_ data: Data) { lock.lock(); stdout.append(data); lock.unlock() }
    func appendStderr(_ data: Data) { lock.lock(); stderr.append(data); lock.unlock() }
    func output() -> (Data, Data) { lock.lock(); defer { lock.unlock() }; return (stdout, stderr) }

    var wasCancelled: Bool { lock.lock(); defer { lock.unlock() }; return cancelled }
    var timedOut: Bool { lock.lock(); defer { lock.unlock() }; return didTimeOut }
    func markTimedOut() { lock.lock(); didTimeOut = true; lock.unlock() }

    /// Records the launched process; kills it at once if cancel() already ran.
    func launched(_ p: Process) {
        lock.lock()
        process = p
        let alreadyCancelled = cancelled
        lock.unlock()
        if alreadyCancelled { ProcessRunner.terminateTree(of: p) }
    }

    func cancel() {
        lock.lock()
        cancelled = true
        let p = process
        lock.unlock()
        if let p, p.isRunning { ProcessRunner.terminateTree(of: p) }
    }
}
