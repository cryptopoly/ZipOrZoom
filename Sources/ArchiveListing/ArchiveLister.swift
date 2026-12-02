import Foundation

public struct ListingLimits: Sendable {
    /// Wall-clock limit for the whole listing; 7zz is killed after it.
    public var timeout: TimeInterval
    /// Maximum bytes of 7zz output kept; 7zz is killed beyond it.
    public var maxOutputBytes: Int
    /// Compressed tars must be decompressed in full to list them, so large
    /// ones are not attempted.
    public var maxCompressedTarBytes: Int64

    public init(timeout: TimeInterval = 5, maxOutputBytes: Int = 16 << 20, maxCompressedTarBytes: Int64 = 512 << 20) {
        self.timeout = timeout
        self.maxOutputBytes = maxOutputBytes
        self.maxCompressedTarBytes = maxCompressedTarBytes
    }
}

public enum ListingError: Error, Equatable {
    case unsupportedFormat
    case toolMissing
    case timedOut
    case outputTooLarge
    case tooLargeToPreview
    case encrypted
    case failed(String)

    public var message: String {
        switch self {
        case .unsupportedFormat: return "This archive format cannot be previewed."
        case .toolMissing: return "The bundled 7-Zip tool is missing."
        case .timedOut: return "Listing took too long. Open the archive in ZipOrZoom to see its contents."
        case .outputTooLarge: return "The archive has too many entries to preview. Open it in ZipOrZoom."
        case .tooLargeToPreview: return "This compressed tar is too large to preview. Open it in ZipOrZoom."
        case .encrypted: return "This archive is encrypted. Open it in ZipOrZoom and enter the password."
        case .failed(let detail): return detail.isEmpty ? "The archive could not be read." : detail
        }
    }
}

/// Lists archives with a 7zz binary under a time and output limit. 7zz never
/// prompts (stdin is closed, `-p` passes an empty password) and its output is
/// read while it runs, so large listings cannot fill the pipe and hang.
public enum ArchiveLister {

    public static func list(_ archive: URL, sevenZip: URL?, limits: ListingLimits = ListingLimits()) -> Result<SevenZipListing.Parsed, ListingError> {
        guard let kind = ArchiveNames.kind(of: archive.lastPathComponent) else { return .failure(.unsupportedFormat) }
        // Not isExecutableFile: inside the Quick Look sandbox access(X_OK) reports
        // false for the bundled 7zz even though it can be run.
        guard let sevenZip, FileManager.default.fileExists(atPath: sevenZip.path) else { return .failure(.toolMissing) }

        let lister = Process()
        lister.executableURL = sevenZip
        var feeder: Process?

        switch kind {
        case .direct:
            lister.arguments = ["l", "-slt", "-ba", "-p", "--", archive.path]
            lister.standardInput = FileHandle.nullDevice
        case .compressedTar:
            let size = (try? archive.resourceValues(forKeys: [.fileSizeKey]).fileSize).map(Int64.init) ?? 0
            guard size <= limits.maxCompressedTarBytes else { return .failure(.tooLargeToPreview) }
            let decompress = Process()
            decompress.executableURL = sevenZip
            decompress.arguments = ["e", "-so", "-p", "--", archive.path]
            decompress.standardInput = FileHandle.nullDevice
            decompress.standardError = FileHandle.nullDevice
            let pipe = Pipe()
            decompress.standardOutput = pipe
            lister.arguments = ["l", "-slt", "-ba", "-si", "-ttar"]
            lister.standardInput = pipe
            feeder = decompress
        }

        let stdout = Pipe()
        let stderr = Pipe()
        lister.standardOutput = stdout
        lister.standardError = stderr

        let processes = [feeder, lister].compactMap { $0 }
        let out = Collector(limit: limits.maxOutputBytes) { processes.forEach(terminate) }
        let err = Collector(limit: 64 << 10, onOverflow: {})
        let readers = DispatchGroup()

        do {
            for process in processes { try process.run() }
        } catch {
            processes.forEach(terminate)
            return .failure(.failed("Could not start 7-Zip: \(error.localizedDescription)"))
        }
        // Our copies of the write ends must close so EOF arrives when 7zz exits.
        if let pipe = feeder?.standardOutput as? Pipe { try? pipe.fileHandleForWriting.close() }
        try? stdout.fileHandleForWriting.close()
        try? stderr.fileHandleForWriting.close()

        drain(stdout.fileHandleForReading, into: out, group: readers)
        drain(stderr.fileHandleForReading, into: err, group: readers)

        var timedOut = false
        if readers.wait(timeout: .now() + limits.timeout) == .timedOut {
            timedOut = true
            processes.forEach(terminate)
            readers.wait()
        }
        processes.forEach { $0.waitUntilExit() }

        if timedOut { return .failure(.timedOut) }
        if out.overflowed { return .failure(.outputTooLarge) }

        let text = String(decoding: out.data, as: UTF8.self)
        let errorText = String(decoding: err.data, as: UTF8.self)
        let combined = text + errorText
        if combined.contains("Wrong password") || combined.contains("Cannot open encrypted") || combined.contains("Can not open encrypted") {
            return .failure(.encrypted)
        }
        guard lister.terminationStatus == 0 else {
            let detail = errorText.split(separator: "\n").first { $0.contains("ERROR") }.map(String.init) ?? ""
            return .failure(.failed(detail.trimmingCharacters(in: .whitespaces)))
        }
        return .success(SevenZipListing.parse(text))
    }

    private static func terminate(_ process: Process) {
        guard process.isRunning else { return }
        kill(process.processIdentifier, SIGKILL)
    }

    private static func drain(_ handle: FileHandle, into collector: Collector, group: DispatchGroup) {
        group.enter()
        DispatchQueue.global(qos: .userInitiated).async {
            while true {
                let chunk = handle.availableData
                if chunk.isEmpty { break }
                collector.append(chunk)
            }
            group.leave()
        }
    }
}

private final class Collector: @unchecked Sendable {
    private let lock = NSLock()
    private let limit: Int
    private let onOverflow: () -> Void
    private var buffer = Data()
    private var didOverflow = false

    init(limit: Int, onOverflow: @escaping () -> Void) {
        self.limit = limit
        self.onOverflow = onOverflow
    }

    var data: Data { lock.lock(); defer { lock.unlock() }; return buffer }
    var overflowed: Bool { lock.lock(); defer { lock.unlock() }; return didOverflow }

    func append(_ chunk: Data) {
        lock.lock()
        let first = !didOverflow && buffer.count + chunk.count > limit
        if first { didOverflow = true }
        if !didOverflow { buffer.append(chunk) }
        lock.unlock()
        if first { onOverflow() }
    }
}
