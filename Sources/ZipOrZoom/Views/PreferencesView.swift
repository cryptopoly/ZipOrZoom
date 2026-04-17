import SwiftUI

struct PreferencesView: View {
    @EnvironmentObject var prefs: PreferencesViewModel
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(spacing: 0) {
            TabView {
                generalTab
                    .tabItem { Label("General", systemImage: "gear") }

                extractionTab
                    .tabItem { Label("Extraction", systemImage: "arrow.down.to.line") }

                toolsTab
                    .tabItem { Label("Tools", systemImage: "wrench.and.screwdriver") }

                updatesTab
                    .tabItem { Label("Updates", systemImage: "arrow.triangle.2.circlepath") }
            }
            .padding()

            Divider()

            HStack {
                Spacer()
                Button("Done") { dismiss() }
                    .keyboardShortcut(.defaultAction)
            }
            .padding()
        }
        .frame(width: 500, height: 420)
    }

    private var generalTab: some View {
        Form {
            Picker("Default archive format:", selection: $prefs.defaultFormat) {
                ForEach(ArchiveFormat.creatableFormats) { format in
                    Text(format.displayName).tag(format.rawValue)
                }
            }

            HStack {
                Text("Default compression level:")
                Slider(
                    value: Binding(
                        get: { Double(prefs.defaultCompressionLevel) },
                        set: { prefs.defaultCompressionLevel = Int($0) }
                    ),
                    in: 0...9, step: 1
                )
                Text("\(prefs.defaultCompressionLevel)")
                    .monospacedDigit()
                    .frame(width: 20)
            }

            Toggle("Show hidden files in archives", isOn: $prefs.showHiddenFiles)
        }
    }

    private var extractionTab: some View {
        Form {
            Toggle("Open folder after extraction", isOn: $prefs.openAfterExtraction)
            Toggle("Confirm before overwriting files", isOn: $prefs.confirmBeforeOverwrite)
            Toggle("Delete archive after extraction", isOn: $prefs.deleteArchiveAfterExtraction)
            Toggle("Preserve file permissions", isOn: $prefs.preservePermissions)
        }
    }

    private var updatesTab: some View {
        Form {
            Toggle("Automatically check for updates", isOn: $prefs.autoCheckForUpdates)

            VStack(alignment: .leading, spacing: 4) {
                Text("Update Server URL (Developer)")
                    .font(.caption).foregroundColor(.secondary)
                TextField("http://localhost:4040", text: $prefs.updateServerURL)
                    .textFieldStyle(.roundedBorder)
                    .font(.system(.body, design: .monospaced))
            }

            HStack {
                Text("Current version: \(AppVersion.current)")
                    .font(.caption).foregroundColor(.secondary)
                Spacer()
            }
        }
    }

    private var toolsTab: some View {
        FormatPluginsManagementView()
    }
}

struct FormatPluginsManagementView: View {
    @State private var plugins = FormatPluginManager.allPlugins
    @State private var installingId: String? = nil
    @State private var resultMessage: String? = nil
    @State private var resultIsError = false

    var body: some View {
        Form {
            Section {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text("Format Plugins")
                            .font(.headline)
                        Spacer()
                        Text(FormatPluginManager.architecture)
                            .font(.caption)
                            .foregroundColor(.secondary)
                    }

                    ForEach(plugins) { plugin in
                        HStack(spacing: 8) {
                            Image(systemName: plugin.isInstalled ? "checkmark.circle.fill" : "xmark.circle")
                                .foregroundColor(plugin.isInstalled ? .green : .secondary)
                                .font(.system(size: 12))
                            VStack(alignment: .leading, spacing: 1) {
                                Text(plugin.displayName)
                                    .font(.callout)
                                if let path = plugin.installedPath {
                                    Text(path)
                                        .font(.caption2)
                                        .foregroundColor(.secondary)
                                }
                            }
                            Spacer()
                            if !plugin.isInstalled && FormatPluginManager.isHomebrewInstalled {
                                Button(installingId == plugin.id ? "Installing..." : "Install") {
                                    Task { await install(plugin) }
                                }
                                .controlSize(.small)
                                .disabled(installingId != nil)
                            }
                        }
                    }

                    if !FormatPluginManager.isHomebrewInstalled {
                        Divider()
                        Text("Homebrew is required to install plugins.")
                            .font(.caption)
                            .foregroundColor(.secondary)
                        Text("/bin/bash -c \"$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)\"")
                            .font(.system(.caption2, design: .monospaced))
                            .textSelection(.enabled)
                    }

                    if let msg = resultMessage {
                        Text(msg)
                            .font(.caption)
                            .foregroundColor(resultIsError ? .red : .green)
                    }

                    Divider()

                    Text("Built-in Tools")
                        .font(.headline)
                        .padding(.top, 4)

                    ToolStatusRow(name: "zip", path: "/usr/bin/zip")
                    ToolStatusRow(name: "unzip", path: "/usr/bin/unzip")
                    ToolStatusRow(name: "tar", path: "/usr/bin/tar")
                    ToolStatusRow(name: "gzip", path: "/usr/bin/gzip")
                    ToolStatusRow(name: "bzip2", path: "/usr/bin/bzip2")
                    ToolStatusRow(name: "xz", path: ProcessRunner.findTool("xz")?.path)
                }
            }
        }
    }

    private func install(_ plugin: FormatPlugin) async {
        installingId = plugin.id
        resultMessage = nil
        do {
            let msg = try await FormatPluginManager.install(plugin)
            resultMessage = msg
            resultIsError = false
            plugins = FormatPluginManager.allPlugins
        } catch {
            resultMessage = error.localizedDescription
            resultIsError = true
        }
        installingId = nil
    }
}

struct ToolStatusRow: View {
    let name: String
    let path: String?

    init(name: String, path: String?) {
        self.name = name
        self.path = path
    }

    init(name: String, path: String) {
        self.name = name
        self.path = FileManager.default.fileExists(atPath: path) ? path : nil
    }

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: path != nil ? "checkmark.circle.fill" : "minus.circle")
                .font(.system(size: 10))
                .foregroundColor(path != nil ? .green : .secondary)
            Text(name)
                .font(.system(.caption, design: .monospaced))
                .frame(width: 50, alignment: .leading)
            Text(path ?? "not found")
                .font(.caption)
                .foregroundColor(.secondary)
        }
    }
}
