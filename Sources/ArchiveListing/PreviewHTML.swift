import Foundation

/// Renders an archive listing as a self-contained HTML page for Quick Look.
/// Colours follow the system light/dark appearance.
public enum PreviewHTML {

    public static func render(
        fileName: String,
        archiveSize: Int64?,
        listing: Result<SevenZipListing.Parsed, ListingError>,
        maxRows: Int = 3000
    ) -> String {
        var summary = [ArchiveNames.formatLabel(of: fileName)]
        if let archiveSize { summary.append(formatSize(archiveSize)) }
        var body = ""

        switch listing {
        case .failure(let error):
            body = "<p class=\"note\">\(escape(error.message))</p>"
        case .success(let parsed):
            let tree = Node.build(parsed.entries)
            let files = parsed.entries.filter { !$0.isDirectory }
            let total = files.reduce(Int64(0)) { $0 + $1.size }
            summary.append("\(files.count) file\(files.count == 1 ? "" : "s")")
            summary.append("\(tree.folderCount) folder\(tree.folderCount == 1 ? "" : "s")")
            summary.append("\(formatSize(total)) uncompressed")

            var rows: [String] = []
            var hidden = 0
            tree.renderChildren(depth: 0, maxRows: maxRows, rows: &rows, hidden: &hidden)
            body = "<table><thead><tr><th>Name</th><th class=\"num\">Size</th></tr></thead><tbody>\n"
                + rows.joined(separator: "\n") + "\n</tbody></table>"
            if parsed.entries.isEmpty { body += "<p class=\"note\">The archive is empty.</p>" }
            if hidden > 0 { body += "<p class=\"note\">\(hidden) more items not shown.</p>" }
            if parsed.unsafeCount > 0 {
                body += "<p class=\"warn\">\(parsed.unsafeCount) entries with unsafe paths (absolute or ..) are hidden.</p>"
            }
        }

        return """
        <!DOCTYPE html>
        <html><head><meta charset="utf-8">
        <meta name="color-scheme" content="light dark">
        <style>
        :root { color-scheme: light dark; --muted: #6e6e73; --line: #e5e5ea; --warn: #b25000; }
        @media (prefers-color-scheme: dark) { :root { --muted: #98989d; --line: #38383a; --warn: #ff9f0a; } }
        body { font: 13px -apple-system, BlinkMacSystemFont, sans-serif; margin: 0; padding: 16px; background: Canvas; color: CanvasText; }
        h1 { font-size: 15px; font-weight: 600; margin: 0 0 2px; word-break: break-all; }
        .meta { color: var(--muted); font-size: 12px; margin-bottom: 12px; }
        table { width: 100%; border-collapse: collapse; }
        th { text-align: left; font-weight: 500; color: var(--muted); padding: 4px 8px; border-bottom: 1px solid var(--line); }
        td { padding: 3px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 520px; }
        .num { text-align: right; font-variant-numeric: tabular-nums; color: var(--muted); }
        .dir { font-weight: 600; }
        .note { color: var(--muted); }
        .warn { color: var(--warn); }
        </style></head><body>
        <h1>\(escape(fileName))</h1>
        <div class="meta">\(escape(summary.joined(separator: " · ")))</div>
        \(body)
        </body></html>
        """
    }

    public static func formatSize(_ bytes: Int64) -> String {
        ByteCountFormatter.string(fromByteCount: max(bytes, 0), countStyle: .file)
    }

    static func escape(_ text: String) -> String {
        var result = ""
        result.reserveCapacity(text.count)
        for character in text {
            switch character {
            case "&": result += "&amp;"
            case "<": result += "&lt;"
            case ">": result += "&gt;"
            case "\"": result += "&quot;"
            case "'": result += "&#39;"
            default: result.append(character)
            }
        }
        return result
    }
}

/// Folder tree built from entry paths; folders that only appear as parents
/// of files are created implicitly.
final class Node {
    let name: String
    var isDirectory: Bool
    var size: Int64 = 0
    var children: [String: Node] = [:]

    init(name: String, isDirectory: Bool) {
        self.name = name
        self.isDirectory = isDirectory
    }

    static func build(_ entries: [ArchiveEntry]) -> Node {
        let root = Node(name: "", isDirectory: true)
        for entry in entries {
            let parts = entry.path.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
            var node = root
            for (index, part) in parts.enumerated() {
                let isLast = index == parts.count - 1
                let child = node.children[part] ?? Node(name: part, isDirectory: !isLast || entry.isDirectory)
                if !isLast || entry.isDirectory { child.isDirectory = true }
                node.children[part] = child
                node = child
            }
            if !entry.isDirectory { node.size = entry.size }
        }
        return root
    }

    var folderCount: Int {
        children.values.reduce(0) { $0 + ($1.isDirectory ? 1 + $1.folderCount : 0) }
    }

    private var sortedChildren: [Node] {
        children.values.sorted { lhs, rhs in
            if lhs.isDirectory != rhs.isDirectory { return lhs.isDirectory }
            return lhs.name.localizedStandardCompare(rhs.name) == .orderedAscending
        }
    }

    private var descendantCount: Int {
        children.values.reduce(0) { $0 + 1 + $1.descendantCount }
    }

    func renderChildren(depth: Int, maxRows: Int, rows: inout [String], hidden: inout Int) {
        for child in sortedChildren {
            guard rows.count < maxRows else {
                hidden += 1 + child.descendantCount
                continue
            }
            let indent = 8 + depth * 16
            let name = PreviewHTML.escape(child.name) + (child.isDirectory ? "/" : "")
            let size = child.isDirectory ? "" : PreviewHTML.formatSize(child.size)
            rows.append("<tr><td style=\"padding-left:\(indent)px\"\(child.isDirectory ? " class=\"dir\"" : "")>\(name)</td><td class=\"num\">\(size)</td></tr>")
            child.renderChildren(depth: depth + 1, maxRows: maxRows, rows: &rows, hidden: &hidden)
        }
    }
}
