import QuickLookUI
import Foundation

/// Quick Look preview extension for archive files.
/// Shows a rich HTML table of archive contents when pressing Space in Finder.
class PreviewProvider: QLPreviewProvider, QLPreviewingController {

    func providePreview(for request: QLFilePreviewRequest) async throws -> QLPreviewReply {
        let url = request.fileURL
        return QLPreviewReply(dataOfContentType: .html, contentSize: CGSize(width: 640, height: 800)) { replyToUpdate in
            replyToUpdate.title = url.lastPathComponent
            replyToUpdate.stringEncoding = .utf8
            let html = ArchiveQuickLookHelper.generateHTML(for: url)
            return Data(html.utf8)
        }
    }
}

/// Generates a rich HTML preview of archive contents.
enum ArchiveQuickLookHelper {

    static func generateHTML(for url: URL) -> String {
        let name = url.lastPathComponent
        let nameLower = name.lowercased()
        let format = detectFormat(nameLower)
        let archiveSize: String
        if let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
           let size = attrs[.size] as? Int64 {
            archiveSize = formatSize(size)
        } else {
            archiveSize = "Unknown"
        }

        let entries = listContents(url: url, format: format) ?? []
        let fileCount = entries.filter { !$0.isDir }.count
        let dirCount  = entries.filter { $0.isDir }.count

        var rows = ""
        for entry in entries.prefix(500) {
            let icon = entry.isDir ? "📁" : iconFor(entry.name)
            let sizeCell = entry.isDir ? "<em>—</em>" : entry.size
            let ratio = entry.ratio.map { "<span class='ratio'>\($0)%</span>" } ?? ""
            rows += "<tr><td>\(icon) \(htmlEscape(entry.name))</td><td>\(sizeCell)</td><td>\(htmlEscape(entry.compressed))</td><td>\(ratio)</td></tr>\n"
        }
        let overflow = entries.count > 500 ? "<p class='overflow'>… and \(entries.count - 500) more items</p>" : ""

        return """
        <!DOCTYPE html>
        <html>
        <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, sans-serif; font-size: 13px; margin: 0; padding: 16px; background: #1e1e1e; color: #e0e0e0; }
          .header { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
          .archive-icon { font-size: 36px; }
          .archive-name { font-size: 16px; font-weight: 600; word-break: break-all; }
          .meta { font-size: 12px; color: #999; margin-top: 2px; }
          .badge { display: inline-block; background: #2a5db0; color: #fff; border-radius: 4px; padding: 1px 7px; font-size: 11px; font-weight: 600; margin-right: 6px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th { text-align: left; padding: 6px 8px; background: #2a2a2a; color: #aaa; border-bottom: 1px solid #444; position: sticky; top: 0; }
          td { padding: 4px 8px; border-bottom: 1px solid #2a2a2a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 300px; }
          tr:hover td { background: #2a2a2a; }
          .ratio { color: #4caf50; font-size: 11px; }
          .overflow { color: #888; font-style: italic; font-size: 11px; margin-top: 8px; }
        </style>
        </head>
        <body>
        <div class="header">
          <div class="archive-icon">🗜</div>
          <div>
            <div class="archive-name">\(htmlEscape(name))</div>
            <div class="meta"><span class="badge">\(format)</span>\(fileCount) file(s), \(dirCount) folder(s) · \(archiveSize)</div>
          </div>
        </div>
        <table>
          <thead><tr><th>Name</th><th>Size</th><th>Compressed</th><th>Ratio</th></tr></thead>
          <tbody>\(rows)</tbody>
        </table>
        \(overflow)
        </body>
        </html>
        """
    }

    // MARK: - Entry type

    struct Entry {
        let name: String
        let size: String
        let compressed: String
        let ratio: String?
        let isDir: Bool
    }

    // MARK: - Format detection

    static func detectFormat(_ name: String) -> String {
        if name.hasSuffix(".zip") { return "ZIP" }
        if name.hasSuffix(".tar.gz") || name.hasSuffix(".tgz") { return "TAR.GZ" }
        if name.hasSuffix(".tar.bz2") || name.hasSuffix(".tbz2") { return "TAR.BZ2" }
        if name.hasSuffix(".tar.xz") || name.hasSuffix(".txz") { return "TAR.XZ" }
        if name.hasSuffix(".tar.zst") || name.hasSuffix(".tzst") { return "TAR.ZST" }
        if name.hasSuffix(".tar") { return "TAR" }
        if name.hasSuffix(".rar") { return "RAR" }
        if name.hasSuffix(".7z") { return "7Z" }
        if name.hasSuffix(".gz") { return "GZIP" }
        if name.hasSuffix(".bz2") { return "BZIP2" }
        if name.hasSuffix(".xz") { return "XZ" }
        if name.hasSuffix(".zst") { return "ZSTD" }
        if name.hasSuffix(".lz4") { return "LZ4" }
        return "Archive"
    }

    // MARK: - Content listing

    private static func listContents(url: URL, format: String) -> [Entry]? {
        switch format {
        case "ZIP": return listZip(url)
        case "TAR", "TAR.GZ", "TAR.BZ2", "TAR.XZ": return listTar(url, format: format)
        case "7Z": return list7z(url)
        case "RAR": return listRar(url)
        default: return nil
        }
    }

    private static func listZip(_ url: URL) -> [Entry]? {
        guard let output = runTool("/usr/bin/unzip", args: ["-v", url.path]) else { return nil }
        var entries: [Entry] = []
        var inListing = false
        for line in output.components(separatedBy: "\n") {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if trimmed.hasPrefix("-------") { if inListing { break }; inListing = true; continue }
            guard inListing else { continue }
            let parts = trimmed.split(maxSplits: 7, omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)
            guard parts.count >= 8 else { continue }
            let rawSize = Int64(parts[0]) ?? 0
            let rawComp = Int64(parts[2]) ?? 0
            let path = parts[7]
            let isDir = path.hasSuffix("/")
            let name = isDir ? String(path.dropLast()).components(separatedBy: "/").last.map { $0 + "/" } ?? path
                             : path.components(separatedBy: "/").last ?? path
            let ratio: String? = rawSize > 0 ? String(Int((1.0 - Double(rawComp) / Double(rawSize)) * 100)) : nil
            entries.append(Entry(name: name, size: formatSize(rawSize), compressed: formatSize(rawComp), ratio: ratio, isDir: isDir))
        }
        return entries.isEmpty ? nil : entries
    }

    private static func listTar(_ url: URL, format: String) -> [Entry]? {
        var args = ["-t", "-v", "-f", url.path]
        switch format {
        case "TAR.GZ":  args.insert("-z", at: 0)
        case "TAR.BZ2": args.insert("-j", at: 0)
        case "TAR.XZ":  args.insert("-J", at: 0)
        default: break
        }
        guard let output = runTool("/usr/bin/tar", args: args) else { return nil }
        var entries: [Entry] = []
        for line in output.components(separatedBy: "\n") {
            let t = line.trimmingCharacters(in: .whitespaces)
            guard !t.isEmpty else { continue }
            let parts = t.split(maxSplits: 8, omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)
            guard parts.count >= 9 else { continue }
            let size = Int64(parts[4]) ?? 0
            let path = parts[8]
            let isDir = parts[0].hasPrefix("d")
            let clean = path.hasPrefix("./") ? String(path.dropFirst(2)) : path
            guard !clean.isEmpty else { continue }
            let name = clean.components(separatedBy: "/").last(where: { !$0.isEmpty }) ?? clean
            entries.append(Entry(name: isDir ? name + "/" : name, size: formatSize(size), compressed: "—", ratio: nil, isDir: isDir))
        }
        return entries.isEmpty ? nil : entries
    }

    private static func list7z(_ url: URL) -> [Entry]? {
        let tool = findTool("7zz") ?? findTool("7z")
        guard let toolPath = tool,
              let output = runTool(toolPath, args: ["l", url.path]) else { return nil }
        var entries: [Entry] = []
        var inListing = false
        for line in output.components(separatedBy: "\n") {
            let t = line.trimmingCharacters(in: .whitespaces)
            if t.hasPrefix("-------") { if inListing { break }; inListing = true; continue }
            guard inListing else { continue }
            let parts = t.split(maxSplits: 5, omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)
            guard parts.count >= 6 else { continue }
            let rawSize = Int64(parts[3]) ?? 0
            let rawComp = Int64(parts[4]) ?? 0
            let attr = parts[2]
            let name = parts[5]
            let isDir = attr.hasPrefix("D")
            let ratio: String? = rawSize > 0 ? String(Int((1.0 - Double(rawComp) / Double(rawSize)) * 100)) : nil
            entries.append(Entry(name: isDir ? name + "/" : name, size: formatSize(rawSize), compressed: formatSize(rawComp), ratio: ratio, isDir: isDir))
        }
        return entries.isEmpty ? nil : entries
    }

    private static func listRar(_ url: URL) -> [Entry]? {
        guard let output = runTool("/usr/bin/tar", args: ["-t", "-v", "-f", url.path]) else { return nil }
        var entries: [Entry] = []
        for line in output.components(separatedBy: "\n") {
            let t = line.trimmingCharacters(in: .whitespaces)
            guard !t.isEmpty else { continue }
            let parts = t.split(maxSplits: 8, omittingEmptySubsequences: true, whereSeparator: \.isWhitespace).map(String.init)
            guard parts.count >= 9 else { continue }
            let size = Int64(parts[4]) ?? 0
            let path = parts[8]
            let isDir = parts[0].hasPrefix("d")
            let name = path.components(separatedBy: "/").last(where: { !$0.isEmpty }) ?? path
            entries.append(Entry(name: isDir ? name + "/" : name, size: formatSize(size), compressed: "—", ratio: nil, isDir: isDir))
        }
        return entries.isEmpty ? nil : entries
    }

    // MARK: - Helpers

    private static func runTool(_ path: String, args: [String]) -> String? {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: path)
        process.arguments = args
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = Pipe()
        do {
            try process.run()
            process.waitUntilExit()
            return String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)
        } catch { return nil }
    }

    private static func findTool(_ name: String) -> String? {
        ["/usr/bin/\(name)", "/usr/local/bin/\(name)", "/opt/homebrew/bin/\(name)"]
            .first { FileManager.default.fileExists(atPath: $0) }
    }

    static func formatSize(_ bytes: Int64) -> String {
        if bytes <= 0  { return "0 B" }
        if bytes < 1024 { return "\(bytes) B" }
        if bytes < 1_048_576 { return "\(bytes / 1024) KB" }
        if bytes < 1_073_741_824 { return String(format: "%.1f MB", Double(bytes) / 1_048_576) }
        return String(format: "%.1f GB", Double(bytes) / 1_073_741_824)
    }

    private static func htmlEscape(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;")
         .replacingOccurrences(of: "<", with: "&lt;")
         .replacingOccurrences(of: ">", with: "&gt;")
    }

    private static func iconFor(_ name: String) -> String {
        let ext = (name as NSString).pathExtension.lowercased()
        switch ext {
        case "jpg", "jpeg", "png", "gif", "webp", "heic", "tiff": return "🖼"
        case "mp4", "mov", "avi", "mkv", "m4v": return "🎬"
        case "mp3", "m4a", "aac", "flac", "wav": return "🎵"
        case "pdf": return "📄"
        case "zip", "rar", "7z", "tar", "gz": return "🗜"
        case "swift", "py", "js", "ts", "go", "rs", "c", "cpp", "h": return "👨‍💻"
        case "app", "dmg", "pkg": return "📦"
        default: return "📄"
        }
    }
}
