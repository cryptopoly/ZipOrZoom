import SwiftUI

@main
struct ZipOrZoomApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @StateObject private var browserVM = ArchiveBrowserViewModel()
    @StateObject private var prefsVM = PreferencesViewModel()
    @StateObject private var updateVM = UpdateViewModel()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(browserVM)
                .environmentObject(prefsVM)
                .environmentObject(updateVM)
                .frame(minWidth: 800, minHeight: 500)
                .onOpenURL { url in
                    handleURL(url)
                }
        }
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("New Archive...") {
                    browserVM.showCreateSheet = true
                }
                .keyboardShortcut("n")

                Button("Open Archive...") {
                    let panel = NSOpenPanel()
                    panel.allowedContentTypes = ArchiveFormat.allContentTypes
                    panel.allowsMultipleSelection = false
                    if panel.runModal() == .OK, let url = panel.url {
                        Task { await browserVM.openArchive(url: url) }
                    }
                }
                .keyboardShortcut("o")

                Divider()

                Button("Close Archive") {
                    browserVM.closeArchive()
                }
                .keyboardShortcut("w")
                .disabled(browserVM.archiveURL == nil)

                Divider()

                Menu("Recent Archives") {
                    if browserVM.recentArchives.isEmpty {
                        Text("No Recent Archives")
                    } else {
                        ForEach(browserVM.recentArchives, id: \.self) { url in
                            Button(url.lastPathComponent) {
                                Task { await browserVM.openArchive(url: url) }
                            }
                        }
                        Divider()
                        Button("Clear Recents") {
                            RecentArchivesManager.clearRecents()
                            browserVM.recentArchives = []
                        }
                    }
                }

                Divider()

                Button("Reveal in Finder") {
                    browserVM.revealInFinder()
                }
                .keyboardShortcut("r", modifiers: [.command, .shift])
                .disabled(browserVM.archiveURL == nil)

                Button("Open in Terminal") {
                    browserVM.openInTerminal()
                }
                .disabled(browserVM.archiveURL == nil)
            }

            CommandMenu("Commands") {
                Button("Add Files to Archive...") {
                    browserVM.showCreateSheet = true
                }
                .keyboardShortcut("a", modifiers: [.command, .shift])
                .disabled(browserVM.archiveURL == nil)

                Button("Extract to Specified Folder...") {
                    browserVM.showExtractSheet = true
                }
                .keyboardShortcut("e")
                .disabled(browserVM.archiveURL == nil)

                Button("Test Archive") {
                    browserVM.showTestSheet = true
                    Task { await browserVM.runTestArchive() }
                }
                .keyboardShortcut("t", modifiers: [.command, .shift])
                .disabled(browserVM.archiveURL == nil)

                Divider()

                Button("Delete Files") {
                    browserVM.showDeleteConfirmation = true
                }
                .keyboardShortcut(.delete)
                .disabled(!browserVM.canDeleteFromArchive)

                Divider()

                Button("Find Files...") {
                    browserVM.isSearchFocused = true
                }
                .keyboardShortcut("f")

                Button("Show Archive Information") {
                    browserVM.showInfoPopover = true
                }
                .keyboardShortcut("i", modifiers: [.command, .shift])
                .disabled(browserVM.archiveURL == nil)

                Toggle("Flat View", isOn: Binding(
                    get: { browserVM.isFlatView },
                    set: { browserVM.isFlatView = $0 }
                ))
                .keyboardShortcut("l", modifiers: [.command, .shift])
                .disabled(browserVM.archiveURL == nil)

                Divider()

                Button("Create SFX Archive...") {
                    browserVM.showSFXSheet = true
                }
                .disabled(browserVM.archiveURL == nil)

                Button("Split Archive...") {
                    browserVM.showSplitSheet = true
                }
                .disabled(browserVM.archiveURL == nil)

                Button("Convert Archive Format...") {
                    browserVM.showRecompressionSheet = true
                }
                .keyboardShortcut("k", modifiers: [.command, .shift])
                .disabled(browserVM.archiveURL == nil)
            }

            CommandMenu("Tools") {
                Button("Benchmark") {
                    browserVM.showBenchmark = true
                }

                Button("Hash / Checksum Files...") {
                    browserVM.showHashSheet = true
                }
                .keyboardShortcut("h", modifiers: [.command, .shift])

                Divider()

                Button("Repair Archive...") {
                    Task { await browserVM.repairArchive() }
                }
                .disabled(!browserVM.canRepairArchive)

                Divider()

                Button("Archive Comment...") {
                    Task { await browserVM.loadArchiveComment() }
                }
                .disabled(!browserVM.canShowComment)

                Button("Lock Archive...") {
                    browserVM.showLockConfirmation = true
                }
                .disabled(!browserVM.canLockArchive)

                Divider()

                Button("Compare Archives...") {
                    browserVM.showDiffSheet = true
                }
                .keyboardShortcut("d", modifiers: [.command, .option])

                Button("Archive Timeline...") {
                    browserVM.showTimelineSheet = true
                }
                .disabled(browserVM.archiveURL == nil)

                Divider()

                Button("Batch Operations...") {
                    browserVM.showBatchSheet = true
                }
                .keyboardShortcut("b", modifiers: [.command, .shift])

                Button("Recompress Archive...") {
                    browserVM.showRecompressionSheet = true
                }

                Divider()

                Button("Smart Presets...") {
                    browserVM.showPresetsSheet = true
                }
                .keyboardShortcut("p", modifiers: [.command, .shift])

                Button("Watch Folders...") {
                    browserVM.showWatchFoldersSheet = true
                }

                Button("Archive Health Dashboard...") {
                    browserVM.showHealthSheet = true
                }
            }

            CommandGroup(replacing: .appSettings) {
                Button("Preferences...") {
                    browserVM.showPreferences = true
                }
                .keyboardShortcut(",")
            }

            CommandGroup(replacing: .help) {
                Button("ZipOrZoom Help") {
                    browserVM.showHelpGuide = true
                }
                .keyboardShortcut("?", modifiers: .command)

                Button("Keyboard Shortcuts") {
                    browserVM.showShortcutSheet = true
                }
                .keyboardShortcut("/", modifiers: .command)

                Divider()

                Button("About ZipOrZoom") {
                    browserVM.showAbout = true
                }

                Button("Check for Updates…") {
                    Task { await updateVM.checkForUpdate() }
                }
            }
        }

        Window("Benchmark", id: "benchmark") {
            BenchmarkView()
        }

        Window("About ZipOrZoom", id: "about") {
            AboutView()
        }
    }

    // MARK: - URL Scheme Handler

    private func handleURL(_ url: URL) {
        // Handle ziporzoom:// scheme from Finder extension
        if url.scheme == "ziporzoom" {
            guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
                  let pathParam = components.queryItems?.first(where: { $0.name == "path" })?.value else {
                // Fallback: treat as file URL
                Task { await browserVM.openArchive(url: url) }
                return
            }
            let fileURL = URL(fileURLWithPath: pathParam)
            let action = url.host ?? "open"

            Task {
                await browserVM.openArchive(url: fileURL)
                // Give the archive a moment to load
                try? await Task.sleep(nanoseconds: 500_000_000)
                switch action {
                case "extract":
                    browserVM.showExtractSheet = true
                case "test":
                    browserVM.showTestSheet = true
                    await browserVM.runTestArchive()
                case "compress":
                    browserVM.showCreateSheet = true
                default:
                    break // "open" just opens the archive
                }
            }
        } else {
            // Regular file URL
            Task { await browserVM.openArchive(url: url) }
        }
    }
}
