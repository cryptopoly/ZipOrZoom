import SwiftUI

/// Sheet that lets users install new archive format support via Homebrew.
/// Shown from Create Archive's "Add Format..." button and from the unsupported format prompt.
struct AddFormatView: View {
    @Environment(\.dismiss) var dismiss
    @State private var plugins = FormatPluginManager.allPlugins
    @State private var installingId: String? = nil
    @State private var resultMessage: String? = nil
    @State private var resultIsError = false
    let preselectedPluginId: String? // Highlight a specific plugin when opened from file-open prompt

    init(preselectedPluginId: String? = nil) {
        self.preselectedPluginId = preselectedPluginId
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text("Add Archive Type")
                    .font(.title2).bold()
                Spacer()
                Text(FormatPluginManager.architecture)
                    .font(.caption)
                    .foregroundColor(.secondary)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 2)
                    .background(Color.secondary.opacity(0.15))
                    .cornerRadius(4)
            }

            if !FormatPluginManager.isHomebrewInstalled {
                homebrewRequired
            } else {
                ScrollView {
                    VStack(spacing: 12) {
                        ForEach(plugins) { plugin in
                            pluginRow(plugin)
                        }
                    }
                }
                .frame(maxHeight: 360)
            }

            if let msg = resultMessage {
                HStack(spacing: 6) {
                    Image(systemName: resultIsError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                        .foregroundColor(resultIsError ? .red : .green)
                    Text(msg)
                        .font(.caption)
                        .foregroundColor(resultIsError ? .red : .green)
                }
            }

            HStack {
                Spacer()
                Button("Done") { dismiss() }
                    .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(width: 520)
    }

    @ViewBuilder
    private func pluginRow(_ plugin: FormatPlugin) -> some View {
        let isHighlighted = plugin.id == preselectedPluginId
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(plugin.displayName)
                        .font(.headline)
                    if plugin.isInstalled {
                        Text("Installed")
                            .font(.caption2)
                            .foregroundColor(.green)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 1)
                            .background(Color.green.opacity(0.15))
                            .cornerRadius(3)
                    }
                }
                Text(plugin.description)
                    .font(.caption)
                    .foregroundColor(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 12) {
                    Text("Extensions: \(plugin.fileExtensions.map { ".\($0)" }.joined(separator: ", "))")
                        .font(.caption2)
                        .foregroundColor(.secondary)
                    Text("brew install \(plugin.brewPackage)")
                        .font(.system(.caption2, design: .monospaced))
                        .foregroundColor(.secondary)
                }
            }

            Spacer()

            if plugin.isInstalled {
                Image(systemName: "checkmark.circle.fill")
                    .foregroundColor(.green)
                    .font(.title3)
            } else {
                Button(installingId == plugin.id ? "Installing..." : "Install") {
                    Task { await install(plugin) }
                }
                .disabled(installingId != nil)
                .controlSize(.small)
            }
        }
        .padding(10)
        .background(
            RoundedRectangle(cornerRadius: 8)
                .fill(isHighlighted && !plugin.isInstalled
                      ? Color.accentColor.opacity(0.08)
                      : Color(nsColor: .controlBackgroundColor))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(isHighlighted && !plugin.isInstalled
                        ? Color.accentColor.opacity(0.4)
                        : Color.clear, lineWidth: 1.5)
        )
    }

    private var homebrewRequired: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundColor(.orange)
                Text("Homebrew is required to install archive format plugins.")
                    .font(.callout)
            }
            Text("Install Homebrew first:")
                .font(.caption)
                .foregroundColor(.secondary)
            Text("/bin/bash -c \"$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)\"")
                .font(.system(.caption, design: .monospaced))
                .textSelection(.enabled)
                .padding(8)
                .background(Color(nsColor: .textBackgroundColor))
                .cornerRadius(4)
        }
    }

    private func install(_ plugin: FormatPlugin) async {
        installingId = plugin.id
        resultMessage = nil
        do {
            let msg = try await FormatPluginManager.install(plugin)
            resultMessage = msg
            resultIsError = false
            // Refresh plugin states
            plugins = FormatPluginManager.allPlugins
        } catch {
            resultMessage = error.localizedDescription
            resultIsError = true
        }
        installingId = nil
    }
}
