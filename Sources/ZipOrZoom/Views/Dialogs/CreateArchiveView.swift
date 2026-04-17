import SwiftUI

struct CreateArchiveView: View {
    @StateObject private var vm = CreateArchiveViewModel()
    @StateObject private var presetsVM = PresetsViewModel()
    @ObservedObject var browserVM: ArchiveBrowserViewModel
    @Environment(\.dismiss) var dismiss
    @State private var showAddFormat = false
    @State private var showAdvanced = false
    @State private var showSevenZipTuning = false
    @State private var showPresetsSheet = false
    @State private var showSizeEstimate = false
    @State private var showDuplicateWarning = false
    @State private var duplicateGroups: [DuplicateGroup] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text("Create Archive")
                        .font(.title2).bold()
                    Spacer()
                    Button {
                        showPresetsSheet = true
                    } label: {
                        Label("Presets", systemImage: "star")
                    }
                    .font(.caption)
                    if !vm.sourceURLs.isEmpty {
                        Button {
                            showSizeEstimate = true
                        } label: {
                            Label("Estimate Size", systemImage: "ruler")
                        }
                        .font(.caption)
                    }
                }

                // Archive name
                HStack {
                    Text("Archive name:")
                        .frame(width: 110, alignment: .trailing)
                    EditableTextField(
                        text: $vm.archiveName,
                        placeholder: "Enter archive name",
                        becomesFirstResponder: true
                    )
                    .frame(height: 22)
                }

                // Destination folder
                HStack {
                    Text("Save to:")
                        .frame(width: 110, alignment: .trailing)
                    Text(vm.destinationURL?.path ?? "Same folder as source files")
                        .lineLimit(1)
                        .truncationMode(.middle)
                        .foregroundColor(vm.destinationURL != nil ? .primary : .secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button("Browse...") {
                        vm.chooseDestination()
                    }
                }

                // Format
                HStack {
                    Text("Format:")
                        .frame(width: 110, alignment: .trailing)
                    Picker("", selection: $vm.format) {
                        ForEach(ArchiveFormat.creatableFormats) { format in
                            Text(format.displayName).tag(format)
                        }
                    }
                    .labelsHidden()
                    .frame(width: 150)

                    Button("Add Format...") {
                        showAddFormat = true
                    }
                    .font(.caption)
                }

                // Compression level
                HStack {
                    Text("Compression:")
                        .frame(width: 110, alignment: .trailing)
                    Slider(
                        value: Binding(
                            get: { Double(vm.compressionLevel) },
                            set: { vm.compressionLevel = Int($0) }
                        ),
                        in: 0...9, step: 1
                    )
                    Text("\(vm.compressionLevel)")
                        .monospacedDigit()
                        .frame(width: 20)
                }

                HStack(alignment: .top, spacing: 0) {
                    Text("")
                        .frame(width: 110)
                    VStack(alignment: .leading) {
                        HStack {
                            Text("Store").font(.caption).foregroundColor(.secondary)
                            Spacer()
                            Text("Best").font(.caption).foregroundColor(.secondary)
                        }
                    }
                }

                // Password (ZIP, RAR, 7Z)
                if vm.format.supportsPassword {
                    GroupBox(encryptionLabel(for: vm.format)) {
                        VStack(spacing: 8) {
                            HStack {
                                Text("Password:")
                                    .frame(width: 80, alignment: .trailing)
                                SecureField("", text: $vm.password)
                                    .textFieldStyle(.roundedBorder)
                            }
                            HStack {
                                Text("Confirm:")
                                    .frame(width: 80, alignment: .trailing)
                                SecureField("", text: $vm.confirmPassword)
                                    .textFieldStyle(.roundedBorder)
                            }
                            if !vm.password.isEmpty && !vm.passwordsMatch {
                                Text("Passwords do not match")
                                    .foregroundColor(.red)
                                    .font(.caption)
                            }
                        }
                        .padding(4)
                    }
                }

                // Split archive
                Toggle("Split archive into volumes", isOn: $vm.splitArchive)
                    .padding(.leading, 114)

                if vm.splitArchive {
                    HStack {
                        Text("Volume size:")
                            .frame(width: 110, alignment: .trailing)
                        TextField("10", text: $vm.splitSize)
                            .textFieldStyle(.roundedBorder)
                            .frame(width: 80)
                        Picker("", selection: $vm.splitUnit) {
                            ForEach(SplitArchiveService.SplitUnit.allCases, id: \.self) { unit in
                                Text(unit.rawValue).tag(unit)
                            }
                        }
                        .labelsHidden()
                        .frame(width: 80)
                    }
                }

                // SFX option
                if vm.format == .zip {
                    Toggle("Create self-extracting archive (SFX)", isOn: $vm.createSFX)
                        .padding(.leading, 114)
                }

                // MARK: - Advanced Options
                ExpandableOptionsSection(
                    title: "Advanced Options",
                    subtitle: "Update mode, solid archives, comments, locking and recovery settings",
                    isExpanded: $showAdvanced
                ) {
                    VStack(alignment: .leading, spacing: 12) {

                        // Update mode (all formats)
                        HStack {
                            Text("Mode:")
                                .frame(width: 106, alignment: .trailing)
                            Picker("", selection: $vm.updateMode) {
                                ForEach(ArchiveUpdateMode.allCases) { mode in
                                    Text(mode.displayName).tag(mode)
                                }
                            }
                            .labelsHidden()
                            .pickerStyle(.segmented)
                        }
                        Text(vm.updateMode.description)
                            .font(.caption)
                            .foregroundColor(.secondary)
                            .padding(.leading, 114)

                        if vm.updateMode == .synchronize {
                            HStack(spacing: 6) {
                                Image(systemName: "exclamationmark.triangle.fill")
                                    .foregroundColor(.orange)
                                    .font(.caption)
                                Text("Synchronize will remove files from the archive that no longer exist on disk.")
                                    .font(.caption)
                                    .foregroundColor(.orange)
                            }
                            .padding(.leading, 114)
                        }

                        Divider()

                        // Solid archive (RAR + 7z)
                        if vm.supportsSolid {
                            Toggle("Solid archive (better compression for similar files)", isOn: $vm.solidArchive)
                                .padding(.leading, 114)
                        }

                        // RAR-specific options
                        if vm.supportsRecovery {
                            Toggle("Add recovery record", isOn: $vm.enableRecoveryRecord)
                                .padding(.leading, 114)
                            if vm.enableRecoveryRecord {
                                HStack {
                                    Text("Recovery:")
                                        .frame(width: 106, alignment: .trailing)
                                    Stepper("\(vm.recoveryRecordPercent)%", value: $vm.recoveryRecordPercent, in: 1...10)
                                        .frame(width: 120)
                                    Text("of archive size")
                                        .font(.caption)
                                        .foregroundColor(.secondary)
                                }
                            }
                        }

                        if vm.supportsLock {
                            Toggle("Lock archive after creation (irreversible)", isOn: $vm.lockArchive)
                                .padding(.leading, 114)
                            if vm.lockArchive {
                                HStack(spacing: 6) {
                                    Image(systemName: "lock.fill")
                                        .foregroundColor(.orange)
                                        .font(.caption)
                                    Text("The archive cannot be modified after locking. This cannot be undone.")
                                        .font(.caption)
                                        .foregroundColor(.orange)
                                }
                                .padding(.leading, 114)
                            }
                        }

                        // Comment (RAR + ZIP)
                        if vm.supportsComment {
                            Divider()
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Archive comment:")
                                    .padding(.leading, 114)
                                TextEditor(text: $vm.archiveComment)
                                    .font(.system(.body, design: .monospaced))
                                    .frame(height: 64)
                                    .overlay(RoundedRectangle(cornerRadius: 4).stroke(Color.secondary.opacity(0.3)))
                                    .padding(.leading, 114)
                            }
                        }
                    }
                    .padding(.top, 8)
                }

                // MARK: - 7-Zip Method Tuning
                if vm.supportsSevenZipTuning {
                    ExpandableOptionsSection(
                        title: "7-Zip Method Settings",
                        subtitle: "Choose the algorithm, dictionary size and custom threading",
                        isExpanded: $showSevenZipTuning
                    ) {
                        VStack(alignment: .leading, spacing: 12) {
                            // Method
                            HStack {
                                Text("Method:")
                                    .frame(width: 106, alignment: .trailing)
                                Picker("", selection: $vm.sevenZipMethod) {
                                    ForEach(SevenZipMethod.allCases) { method in
                                        Text(method.displayName).tag(method)
                                    }
                                }
                                .labelsHidden()
                                .frame(width: 160)
                            }
                            Text(vm.sevenZipMethod.description)
                                .font(.caption)
                                .foregroundColor(.secondary)
                                .padding(.leading, 114)

                            // Dictionary size
                            HStack {
                                Text("Dictionary:")
                                    .frame(width: 106, alignment: .trailing)
                                Picker("", selection: $vm.dictionarySize) {
                                    ForEach(SevenZipDictionarySize.allCases) { size in
                                        Text(size.displayName).tag(size)
                                    }
                                }
                                .labelsHidden()
                                .frame(width: 160)
                            }

                            // Word size
                            Toggle("Custom word size", isOn: $vm.enableCustomWordSize)
                                .padding(.leading, 114)
                            if vm.enableCustomWordSize {
                                HStack {
                                    Text("Word size:")
                                        .frame(width: 106, alignment: .trailing)
                                    Stepper("\(vm.wordSize) bytes", value: $vm.wordSize, in: 8...273, step: 8)
                                }
                            }

                            // Thread count
                            Toggle("Custom thread count", isOn: $vm.useCustomThreadCount)
                                .padding(.leading, 114)
                            if vm.useCustomThreadCount {
                                HStack {
                                    Text("Threads:")
                                        .frame(width: 106, alignment: .trailing)
                                    Stepper("\(vm.threadCount)", value: $vm.threadCount, in: 1...32)
                                    Text("of \(ProcessInfo.processInfo.processorCount) available")
                                        .font(.caption)
                                        .foregroundColor(.secondary)
                                }
                            }
                        }
                        .padding(.top, 8)
                    }
                }

                // Source files
                GroupBox("Files to archive") {
                    VStack(spacing: 4) {
                        List {
                            ForEach(vm.sourceURLs, id: \.self) { url in
                                HStack {
                                    Image(systemName: url.hasDirectoryPath ? "folder" : "doc")
                                        .foregroundColor(.secondary)
                                    Text(url.lastPathComponent)
                                    Spacer()
                                }
                            }
                            .onDelete(perform: vm.removeSource)
                        }
                        .frame(height: 100)

                        HStack {
                            Button("Add Files...") { vm.addFiles() }
                            Spacer()
                            Text("\(vm.sourceURLs.count) item(s)")
                                .font(.caption)
                                .foregroundColor(.secondary)
                        }
                    }
                    .padding(4)
                }

                if let error = vm.errorMessage {
                    Text(error)
                        .foregroundColor(.red)
                        .font(.caption)
                }

                if vm.isCreating {
                    HStack {
                        ProgressView()
                            .controlSize(.small)
                        Text(vm.progress)
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                }

                // Buttons
                HStack {
                    Spacer()
                    Button("Cancel") { dismiss() }
                        .keyboardShortcut(.cancelAction)
                    Button("Create") {
                        Task { await checkDuplicatesAndCreate() }
                    }
                    .disabled(!vm.canCreate || vm.isCreating)
                    .keyboardShortcut(.defaultAction)
                }
            }
            .padding(20)
        }
        .frame(width: 540)
        .sheet(isPresented: $showAddFormat) {
            AddFormatView()
        }
        .sheet(isPresented: $showPresetsSheet) {
            PresetsView(createVM: vm)
        }
        .sheet(isPresented: $showSizeEstimate) {
            CompressedSizeEstimateView(
                sourceURLs: vm.sourceURLs,
                format: vm.format,
                compressionLevel: vm.compressionLevel
            )
        }
        .sheet(isPresented: $showDuplicateWarning) {
            DuplicateWarningView(
                groups: duplicateGroups,
                onDeduplicate: { urlsToRemove in
                    vm.sourceURLs.removeAll { urlsToRemove.contains($0) }
                    showDuplicateWarning = false
                    Task { await doCreate() }
                },
                onIncludeAll: {
                    showDuplicateWarning = false
                    Task { await doCreate() }
                },
                onCancel: { showDuplicateWarning = false }
            )
        }
    }

    private func checkDuplicatesAndCreate() async {
        let groups = await DuplicateDetectionService.findDuplicates(in: vm.sourceURLs)
        if groups.isEmpty {
            await doCreate()
        } else {
            duplicateGroups = groups
            showDuplicateWarning = true
        }
    }

    private func doCreate() async {
        if let url = await vm.createArchive() {
            dismiss()
            await browserVM.openArchive(url: url)
        }
    }

    private func encryptionLabel(for format: ArchiveFormat) -> String {
        switch format {
        case .rar: return "Encryption (AES-256, headers included)"
        case .sevenZip: return "Encryption (AES-256, headers included)"
        default: return "Encryption (ZipCrypto)"
        }
    }
}

private struct ExpandableOptionsSection<Content: View>: View {
    let title: String
    let subtitle: String
    @Binding var isExpanded: Bool
    let content: Content

    init(
        title: String,
        subtitle: String,
        isExpanded: Binding<Bool>,
        @ViewBuilder content: () -> Content
    ) {
        self.title = title
        self.subtitle = subtitle
        self._isExpanded = isExpanded
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                withAnimation(.easeInOut(duration: 0.16)) {
                    isExpanded.toggle()
                }
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: isExpanded ? "chevron.down.circle.fill" : "chevron.right.circle")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundColor(.accentColor)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title)
                            .font(.headline)
                        Text(subtitle)
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }
                    Spacer()
                }
                .contentShape(Rectangle())
                .padding(.vertical, 10)
                .padding(.horizontal, 12)
                .background(
                    RoundedRectangle(cornerRadius: 10)
                        .fill(Color.secondary.opacity(0.08))
                )
            }
            .buttonStyle(.plain)

            if isExpanded {
                content
                    .padding(.leading, 2)
                    .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
    }
}
