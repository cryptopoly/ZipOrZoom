import SwiftUI
import UniformTypeIdentifiers

struct ContentView: View {
    @EnvironmentObject var vm: ArchiveBrowserViewModel
    @EnvironmentObject var prefs: PreferencesViewModel
    @EnvironmentObject var updateVM: UpdateViewModel

    var body: some View {
        VStack(spacing: 0) {
            ToolbarView()
            Divider()
            AddressBarView()
            Divider()

            if vm.archiveURL != nil {
                FileListView()
            } else {
                DashboardView()
            }

            Divider()
            StatusBarView()
        }
        .navigationTitle(vm.windowTitle)
        .onDrop(of: [.fileURL], isTargeted: nil) { providers in
            handleDrop(providers: providers)
            return true
        }
        .sheet(isPresented: $vm.showPasswordPrompt) {
            PasswordPromptView(password: $vm.password) {
                if let url = vm.archiveURL {
                    Task { await vm.openArchive(url: url) }
                }
            }
        }
        .sheet(isPresented: $vm.showCreateSheet) {
            CreateArchiveView(browserVM: vm)
        }
        .sheet(isPresented: $vm.showExtractSheet) {
            if let url = vm.archiveURL {
                ExtractDialogView(archiveURL: url, selectedPaths: vm.selectedPaths, password: vm.password)
            }
        }
        .sheet(isPresented: $vm.showTestSheet) {
            TestArchiveView(result: vm.testResult)
        }
        .sheet(isPresented: $vm.showSplitSheet) {
            if let url = vm.archiveURL {
                SplitArchiveView(archiveURL: url)
            }
        }
        .sheet(isPresented: $vm.showSFXSheet) {
            if let url = vm.archiveURL {
                SFXOptionsView(archiveURL: url)
            }
        }
        .sheet(isPresented: $vm.showBenchmark) {
            BenchmarkView()
                .frame(minWidth: 650, minHeight: 450)
        }
        .sheet(isPresented: $vm.showPreferences) {
            PreferencesView()
                .environmentObject(prefs)
        }
        .sheet(isPresented: $vm.showAbout) {
            AboutView()
        }
        .confirmationDialog(
            "Delete \(vm.selectedItems.count) item(s) from archive?",
            isPresented: $vm.showDeleteConfirmation,
            titleVisibility: .visible
        ) {
            Button("Delete", role: .destructive) {
                Task { await vm.deleteSelectedFromArchive() }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("This will permanently remove the selected files from the ZIP archive. This action cannot be undone.")
        }
        .sheet(isPresented: $vm.showInstallFormatSheet) {
            AddFormatView(preselectedPluginId: vm.missingPluginId)
        }
        // Hash / Checksum sheet (Feature 9)
        .sheet(isPresented: $vm.showHashSheet) {
            HashChecksumView()
        }
        // Archive Comment sheet (Feature 4)
        .sheet(isPresented: $vm.showCommentSheet) {
            ArchiveCommentView(
                comment: $vm.currentArchiveComment,
                archiveName: vm.archiveURL?.lastPathComponent ?? ""
            )
        }
        // Lock confirmation dialog (Feature 3)
        .confirmationDialog(
            "Lock Archive?",
            isPresented: $vm.showLockConfirmation,
            titleVisibility: .visible
        ) {
            Button("Lock Archive", role: .destructive) {
                Task { await vm.lockCurrentArchive() }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Locking prevents any modifications to the archive. This action is permanent and cannot be undone.")
        }
        .sheet(isPresented: $vm.showRepairSheet) {
            VStack(alignment: .leading, spacing: 16) {
                Text("Repair Archive")
                    .font(.title2).bold()
                ScrollView {
                    Text(vm.repairResult ?? "No result")
                        .font(.system(.body, design: .monospaced))
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(height: 200)
                HStack {
                    Spacer()
                    Button("Done") { vm.showRepairSheet = false }
                        .keyboardShortcut(.defaultAction)
                }
            }
            .padding(20)
            .frame(width: 480)
        }
        // Archive Diff sheet
        .sheet(isPresented: $vm.showDiffSheet) {
            ArchiveDiffView()
        }
        // Batch Operations sheet
        .sheet(isPresented: $vm.showBatchSheet) {
            BatchOperationView()
        }
        // Archive Timeline sheet
        .sheet(isPresented: $vm.showTimelineSheet) {
            if let url = vm.archiveURL {
                ArchiveTimelineView(archiveURL: url)
            }
        }
        // Watch Folders sheet
        .sheet(isPresented: $vm.showWatchFoldersSheet) {
            WatchFolderView()
        }
        // Presets sheet
        .sheet(isPresented: $vm.showPresetsSheet) {
            PresetsView(createVM: CreateArchiveViewModel())
        }
        // Recompression sheet
        .sheet(isPresented: $vm.showRecompressionSheet) {
            RecompressionDropZoneView()
        }
        // Health Dashboard sheet
        .sheet(isPresented: $vm.showHealthSheet) {
            HealthDashboardView()
        }
        // Help Guide sheet
        .sheet(isPresented: $vm.showHelpGuide) {
            HelpGuideView()
        }
        // Keyboard Shortcuts sheet
        .sheet(isPresented: $vm.showShortcutSheet) {
            KeyboardShortcutsView()
        }
        // Update available sheet
        .sheet(isPresented: $updateVM.updateAvailable) {
            UpdateAvailableView()
                .environmentObject(updateVM)
        }
        // Auto-check for updates on first appear
        .task {
            if prefs.autoCheckForUpdates && updateVM.shouldAutoCheck() {
                await updateVM.checkForUpdate(serverURL: prefs.updateServerURL)
            }
        }
        .alert("Error", isPresented: .constant(vm.errorMessage != nil)) {
            Button("OK") { vm.errorMessage = nil }
        } message: {
            Text(vm.errorMessage ?? "")
        }
        // Health Dashboard → open archive for repair
        .onReceive(NotificationCenter.default.publisher(for: .openArchiveForRepair)) { notification in
            guard let url = notification.userInfo?["url"] as? URL else { return }
            Task {
                await vm.openArchive(url: url)
                try? await Task.sleep(nanoseconds: 500_000_000)
                await vm.repairArchive()
            }
        }
        // Health Dashboard → open archive for recompression
        .onReceive(NotificationCenter.default.publisher(for: .openArchiveForRecompression)) { notification in
            guard let url = notification.userInfo?["url"] as? URL else { return }
            Task {
                await vm.openArchive(url: url)
                try? await Task.sleep(nanoseconds: 500_000_000)
                vm.showRecompressionSheet = true
            }
        }
    }

    private func handleDrop(providers: [NSItemProvider]) {
        for provider in providers {
            provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier) { data, _ in
                guard let data = data as? Data,
                      let url = URL(dataRepresentation: data, relativeTo: nil) else { return }
                Task { @MainActor in
                    vm.handleDrop(urls: [url])
                }
            }
        }
    }
}
