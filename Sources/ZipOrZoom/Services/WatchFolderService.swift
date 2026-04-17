import Foundation
import CoreServices

// MARK: - Stream context (reference type so it survives C callback)
private final class StreamContext {
    weak var service: WatchFolderService?
    let ruleID: UUID
    init(service: WatchFolderService, ruleID: UUID) {
        self.service = service
        self.ruleID = ruleID
    }
}

// MARK: - File-level FSEvent callback (no captures — context passed via info pointer)
private func honeyShrunkFSCallback(
    _ stream: ConstFSEventStreamRef,
    _ clientInfo: UnsafeMutableRawPointer?,
    _ numEvents: Int,
    _ eventPaths: UnsafeMutableRawPointer,
    _ flags: UnsafePointer<FSEventStreamEventFlags>,
    _ ids: UnsafePointer<FSEventStreamEventId>
) {
    guard let ptr = clientInfo else { return }
    let ctx = Unmanaged<StreamContext>.fromOpaque(ptr).takeUnretainedValue()
    guard let svc = ctx.service else { return }
    let ruleID = ctx.ruleID
    DispatchQueue.main.async { svc.handleFolderEvent(ruleID: ruleID) }
}

// MARK: - Service

final class WatchFolderService: ObservableObject {
    static let shared = WatchFolderService()

    @Published private(set) var rules: [WatchRule] = []
    @Published private(set) var recentActivity: [WatchActivity] = []

    private struct StreamEntry {
        let stream: FSEventStreamRef
        let ctxRetained: Unmanaged<StreamContext>
    }
    private var streams: [UUID: StreamEntry] = [:]
    private let defaultsKey = "ziporzoom.watchRules.v1"
    private var debounce: [UUID: DispatchWorkItem] = [:]

    private init() { load() }

    // MARK: - Persistence

    private func load() {
        if let data = UserDefaults.standard.data(forKey: defaultsKey),
           let decoded = try? JSONDecoder().decode([WatchRule].self, from: data) {
            rules = decoded
            for rule in rules where rule.isEnabled { startStream(rule) }
        }
    }

    private func save() {
        if let data = try? JSONEncoder().encode(rules) {
            UserDefaults.standard.set(data, forKey: defaultsKey)
        }
    }

    // MARK: - CRUD

    func add(_ rule: WatchRule) {
        rules.append(rule)
        save()
        if rule.isEnabled { startStream(rule) }
    }

    func delete(at offsets: IndexSet) {
        for idx in offsets { stopStream(ruleID: rules[idx].id) }
        rules.remove(atOffsets: offsets)
        save()
    }

    func toggle(_ rule: WatchRule) {
        guard let idx = rules.firstIndex(where: { $0.id == rule.id }) else { return }
        rules[idx].isEnabled.toggle()
        save()
        if rules[idx].isEnabled { startStream(rules[idx]) } else { stopStream(ruleID: rule.id) }
    }

    // MARK: - FSEventStream lifecycle

    private func startStream(_ rule: WatchRule) {
        stopStream(ruleID: rule.id)

        // Validate the folder exists, is a directory, and resolve symlinks
        let folderPath = rule.folderURL.path
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: folderPath, isDirectory: &isDir),
              isDir.boolValue else { return }

        // Resolve symlinks to prevent watching arbitrary locations
        let resolved = rule.folderURL.resolvingSymlinksInPath()
        guard resolved.path.hasPrefix("/Users/") || resolved.path.hasPrefix("/tmp/") ||
              resolved.path.hasPrefix("/var/folders/") else { return }

        let ctx = StreamContext(service: self, ruleID: rule.id)
        let retained = Unmanaged.passRetained(ctx)
        var fsCtx = FSEventStreamContext(
            version: 0,
            info: retained.toOpaque(),
            retain: nil,
            release: { ptr in
                guard let p = ptr else { return }
                Unmanaged<StreamContext>.fromOpaque(p).release()
            },
            copyDescription: nil
        )

        let paths = [rule.folderURL.path] as CFArray
        let flags = FSEventStreamCreateFlags(
            kFSEventStreamCreateFlagUseCFTypes | kFSEventStreamCreateFlagFileEvents
        )
        guard let stream = FSEventStreamCreate(
            nil, honeyShrunkFSCallback, &fsCtx, paths,
            FSEventStreamEventId(kFSEventStreamEventIdSinceNow),
            2.0, flags
        ) else {
            retained.release()
            return
        }

        FSEventStreamScheduleWithRunLoop(
            stream, CFRunLoopGetMain(), CFRunLoopMode.defaultMode.rawValue
        )
        FSEventStreamStart(stream)
        streams[rule.id] = StreamEntry(stream: stream, ctxRetained: retained)
    }

    private func stopStream(ruleID: UUID) {
        guard let entry = streams[ruleID] else { return }
        FSEventStreamStop(entry.stream)
        FSEventStreamUnscheduleFromRunLoop(
            entry.stream, CFRunLoopGetMain(), CFRunLoopMode.defaultMode.rawValue
        )
        FSEventStreamInvalidate(entry.stream)
        FSEventStreamRelease(entry.stream)
        streams.removeValue(forKey: ruleID)
        debounce[ruleID]?.cancel()
        debounce.removeValue(forKey: ruleID)
    }

    // MARK: - Event handling (debounced)

    func handleFolderEvent(ruleID: UUID) {
        debounce[ruleID]?.cancel()
        let work = DispatchWorkItem { [weak self] in
            self?.triggerArchive(ruleID: ruleID)
        }
        debounce[ruleID] = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 5.0, execute: work)
    }

    private func triggerArchive(ruleID: UUID) {
        guard let rule = rules.first(where: { $0.id == ruleID && $0.isEnabled }) else { return }
        let activity = WatchActivity(
            ruleID: ruleID,
            folderName: rule.folderName,
            timestamp: Date(),
            status: .running
        )
        recentActivity.insert(activity, at: 0)
        if recentActivity.count > 50 { recentActivity = Array(recentActivity.prefix(50)) }

        Task { await archiveFolder(rule: rule, activityID: activity.id) }
    }

    @MainActor
    private func archiveFolder(rule: WatchRule, activityID: UUID) async {
        let dest = rule.destinationURL ?? rule.folderURL.deletingLastPathComponent()
        let ts = DateFormatter.honeyShrunkCompact.string(from: Date())
        let ext = rule.outputFormat.fileExtensions.first ?? rule.outputFormat.rawValue
        let archiveName = "\(rule.folderName)_\(ts).\(ext)"
        let outputURL = dest.appendingPathComponent(archiveName)
        let options = CreateArchiveOptions(
            format: rule.outputFormat,
            compressionLevel: rule.compressionLevel
        )
        do {
            try await ArchiveService.createArchive(at: outputURL, from: [rule.folderURL], options: options)
            updateActivity(id: activityID, status: .success(outputURL))
            // Auto-add to Health Dashboard for ongoing monitoring
            HealthDashboardService.shared.add(archiveURL: outputURL)
        } catch {
            updateActivity(id: activityID, status: .failure(error.localizedDescription))
        }
    }

    private func updateActivity(id: UUID, status: WatchActivity.ActivityStatus) {
        if let idx = recentActivity.firstIndex(where: { $0.id == id }) {
            recentActivity[idx].status = status
        }
    }

    // MARK: - Stop all (called on app quit)

    func stopAll() {
        for id in streams.keys { stopStream(ruleID: id) }
    }
}

private extension DateFormatter {
    static let honeyShrunkCompact: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "yyyyMMdd_HHmmss"
        return f
    }()
}
