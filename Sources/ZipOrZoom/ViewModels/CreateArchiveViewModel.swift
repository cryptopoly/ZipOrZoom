import SwiftUI

@MainActor
class CreateArchiveViewModel: ObservableObject {
    @Published var sourceURLs: [URL] = [] {
        didSet { updateArchiveName() }
    }
    @Published var archiveName: String = ""
    @Published var format: ArchiveFormat = .zip
    @Published var compressionLevel: Int = 6
    @Published var password: String = ""
    @Published var confirmPassword: String = ""
    @Published var splitArchive: Bool = false
    @Published var splitSize: String = "10"
    @Published var splitUnit: SplitArchiveService.SplitUnit = .megabytes
    @Published var createSFX: Bool = false
    @Published var isCreating: Bool = false
    @Published var progress: String = ""
    @Published var errorMessage: String? = nil
    @Published var destinationURL: URL? = nil

    // MARK: - Feature 5/10: Update mode
    @Published var updateMode: ArchiveUpdateMode = .add

    // MARK: - Feature 1: Recovery records (RAR)
    @Published var enableRecoveryRecord: Bool = false
    @Published var recoveryRecordPercent: Int = 3

    // MARK: - Feature 2: Solid archive (RAR + 7z)
    @Published var solidArchive: Bool = false

    // MARK: - Feature 3: Lock archive (RAR)
    @Published var lockArchive: Bool = false

    // MARK: - Feature 4: Archive comment (RAR + ZIP)
    @Published var archiveComment: String = ""

    // MARK: - Feature 6: 7z compression method
    @Published var sevenZipMethod: SevenZipMethod = .lzma2

    // MARK: - Feature 7: Dictionary and word size (7z)
    @Published var dictionarySize: SevenZipDictionarySize = .mb64
    @Published var enableCustomWordSize: Bool = false
    @Published var wordSize: Int = 32

    // MARK: - Feature 8: Thread count (7z)
    @Published var useCustomThreadCount: Bool = false
    @Published var threadCount: Int = max(1, ProcessInfo.processInfo.processorCount)

    var passwordsMatch: Bool {
        password == confirmPassword
    }

    var canCreate: Bool {
        !sourceURLs.isEmpty && !archiveName.isEmpty
            && (password.isEmpty || passwordsMatch)
    }

    var supportsComment: Bool {
        format == .zip || format == .rar
    }

    var supportsSolid: Bool {
        format == .rar || format == .sevenZip
    }

    var supportsRecovery: Bool {
        format == .rar
    }

    var supportsLock: Bool {
        format == .rar
    }

    var supportsSevenZipTuning: Bool {
        format == .sevenZip
    }

    private func updateArchiveName() {
        if sourceURLs.count == 1 {
            archiveName = sourceURLs[0].deletingPathExtension().lastPathComponent
        } else {
            archiveName = ""
        }
    }

    func addFiles() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.canChooseDirectories = true
        panel.canChooseFiles = true
        if panel.runModal() == .OK {
            sourceURLs.append(contentsOf: panel.urls)
        }
    }

    func chooseDestination() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        panel.prompt = "Choose"
        panel.message = "Choose where to save the archive"
        if panel.runModal() == .OK {
            destinationURL = panel.url
        }
    }

    func removeSource(at offsets: IndexSet) {
        sourceURLs.remove(atOffsets: offsets)
    }

    func createArchive() async -> URL? {
        guard canCreate else { return nil }
        isCreating = true
        errorMessage = nil

        let destDir: URL
        if let chosen = destinationURL {
            destDir = chosen
        } else if let first = sourceURLs.first {
            destDir = first.deletingLastPathComponent()
        } else {
            destDir = FileManager.default.homeDirectoryForCurrentUser
        }

        let ext = format.primaryExtension
        var archiveURL = destDir.appendingPathComponent("\(archiveName).\(ext)")

        do {
            progress = "Creating archive..."
            let options = CreateArchiveOptions(
                format: format,
                compressionLevel: compressionLevel,
                password: password.isEmpty ? nil : password,
                isSFX: createSFX,
                storeSymlinks: false,
                updateMode: updateMode,
                recoveryRecordPercent: enableRecoveryRecord ? recoveryRecordPercent : nil,
                solidArchive: solidArchive,
                lockArchive: lockArchive,
                archiveComment: archiveComment.isEmpty ? nil : archiveComment,
                sevenZipMethod: supportsSevenZipTuning ? sevenZipMethod : nil,
                dictionarySize: supportsSevenZipTuning ? dictionarySize : nil,
                wordSize: (supportsSevenZipTuning && enableCustomWordSize) ? wordSize : nil,
                threadCount: (supportsSevenZipTuning && useCustomThreadCount) ? threadCount : nil
            )
            try await ArchiveService.createArchive(at: archiveURL, from: sourceURLs, options: options)

            if splitArchive {
                progress = "Splitting archive..."
                let splitBytes = SplitArchiveService.parseSplitSize(splitSize, unit: splitUnit)
                _ = try await SplitArchiveService.split(archiveURL: archiveURL, chunkSizeBytes: splitBytes)
            }

            if createSFX && format == .zip {
                progress = "Creating self-extracting archive..."
                let sfxURL = destDir.appendingPathComponent("\(archiveName).sh")
                try SFXService.createSFX(from: archiveURL, outputURL: sfxURL, title: archiveName)
                archiveURL = sfxURL
            }

            progress = "Done!"
            isCreating = false
            return archiveURL
        } catch {
            errorMessage = error.localizedDescription
            progress = ""
            isCreating = false
            return nil
        }
    }
}
