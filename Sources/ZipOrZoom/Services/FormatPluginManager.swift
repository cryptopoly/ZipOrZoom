import Foundation

/// Describes an installable archive format that requires external CLI tools.
struct FormatPlugin: Identifiable {
    let id: String
    let displayName: String
    let description: String
    let fileExtensions: [String]
    let brewPackage: String
    let cliToolName: String
    /// Additional CLI tools this plugin provides (e.g. "7z" also provides "7za")
    let additionalTools: [String]
    /// Whether this plugin enables archive creation, extraction, or both
    let capabilities: Capabilities

    struct Capabilities {
        let canCreate: Bool
        let canExtract: Bool
        let canBrowse: Bool
    }

    var isInstalled: Bool {
        ProcessRunner.findTool(cliToolName) != nil
    }

    var installedPath: String? {
        ProcessRunner.findTool(cliToolName)?.path
    }
}

/// Manages installable format plugins via Homebrew.
enum FormatPluginManager {

    /// All known installable format plugins
    static let allPlugins: [FormatPlugin] = [
        FormatPlugin(
            id: "7zip",
            displayName: "7-Zip (.7z)",
            description: "LZMA2 compression with the best compression ratios. Supports AES-256 encryption and multi-threading.",
            fileExtensions: ["7z"],
            brewPackage: "7zip",
            cliToolName: "7zz",
            additionalTools: ["7z"],
            capabilities: .init(canCreate: true, canExtract: true, canBrowse: true)
        ),
        FormatPlugin(
            id: "zstd",
            displayName: "Zstandard (.zst)",
            description: "Modern high-speed compression by Meta. Up to 510 MB/s compression with excellent ratios. The fastest-growing format.",
            fileExtensions: ["zst", "tar.zst", "tzst"],
            brewPackage: "zstd",
            cliToolName: "zstd",
            additionalTools: [],
            capabilities: .init(canCreate: true, canExtract: true, canBrowse: false)
        ),
        FormatPlugin(
            id: "brotli",
            displayName: "Brotli (.br)",
            description: "Google's compression algorithm. Best ratios for web assets at maximum levels. Supported by all major browsers.",
            fileExtensions: ["br", "tar.br"],
            brewPackage: "brotli",
            cliToolName: "brotli",
            additionalTools: [],
            capabilities: .init(canCreate: true, canExtract: true, canBrowse: false)
        ),
        FormatPlugin(
            id: "lz4",
            displayName: "LZ4 (.lz4)",
            description: "Ultra-fast compression. Best for real-time data processing and streaming. Used in ZFS, Linux kernel, and game engines.",
            fileExtensions: ["lz4", "tar.lz4"],
            brewPackage: "lz4",
            cliToolName: "lz4",
            additionalTools: [],
            capabilities: .init(canCreate: true, canExtract: true, canBrowse: false)
        ),
        FormatPlugin(
            id: "rar",
            displayName: "RAR (.rar)",
            description: "Proprietary archive format with AES-256 encryption and header encryption. Requires the proprietary rar CLI tool.",
            fileExtensions: ["rar"],
            brewPackage: "rar",
            cliToolName: "rar",
            additionalTools: [],
            capabilities: .init(canCreate: true, canExtract: true, canBrowse: true)
        ),
    ]

    /// Plugins that are not yet installed
    static var availablePlugins: [FormatPlugin] {
        allPlugins.filter { !$0.isInstalled }
    }

    /// Plugins that are installed
    static var installedPlugins: [FormatPlugin] {
        allPlugins.filter { $0.isInstalled }
    }

    /// Check if Homebrew is installed
    static var isHomebrewInstalled: Bool {
        ProcessRunner.findTool("brew") != nil
    }

    /// Detect macOS architecture
    static var architecture: String {
        #if arch(arm64)
        return "Apple Silicon (arm64)"
        #else
        return "Intel (x86_64)"
        #endif
    }

    /// Homebrew prefix for current architecture
    static var homebrewPrefix: String {
        #if arch(arm64)
        return "/opt/homebrew"
        #else
        return "/usr/local"
        #endif
    }

    /// Install a plugin via Homebrew
    static func install(_ plugin: FormatPlugin) async throws -> String {
        guard let brew = ProcessRunner.findTool("brew") else {
            throw ArchiveError.toolNotFound("brew (Homebrew)")
        }

        let result = try await ProcessRunner.run(
            executableURL: brew,
            arguments: ["install", plugin.brewPackage]
        )

        if result.succeeded {
            return "\(plugin.displayName) installed successfully on \(architecture)."
        } else {
            throw ArchiveError.creationFailed("Installation failed: \(result.stderr)")
        }
    }

    /// Find a plugin that handles the given file extension
    static func pluginForExtension(_ ext: String) -> FormatPlugin? {
        let lowered = ext.lowercased()
        return allPlugins.first { plugin in
            plugin.fileExtensions.contains(lowered)
        }
    }

    /// Try to identify an unrecognised file by its extension and suggest a plugin
    static func suggestPlugin(for url: URL) -> FormatPlugin? {
        let name = url.lastPathComponent.lowercased()

        // Check compound extensions first
        for plugin in allPlugins {
            for ext in plugin.fileExtensions {
                if ext.contains(".") && name.hasSuffix(".\(ext)") {
                    return plugin.isInstalled ? nil : plugin
                }
            }
        }

        // Check simple extensions
        let ext = url.pathExtension.lowercased()
        guard let plugin = pluginForExtension(ext) else { return nil }
        return plugin.isInstalled ? nil : plugin
    }
}
