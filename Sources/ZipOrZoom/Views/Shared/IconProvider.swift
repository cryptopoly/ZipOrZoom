import SwiftUI

enum IconProvider {
    static func icon(for item: ArchiveItem) -> String {
        if item.isDirectory { return "folder.fill" }
        let ext = (item.name as NSString).pathExtension.lowercased()
        switch ext {
        case "txt", "md", "rtf", "log": return "doc.text"
        case "pdf": return "doc.richtext"
        case "jpg", "jpeg", "png", "gif", "bmp", "tiff", "svg", "webp", "heic": return "photo"
        case "mp3", "wav", "aac", "m4a", "flac", "ogg": return "music.note"
        case "mp4", "mov", "avi", "mkv", "m4v", "wmv", "webm": return "film"
        case "swift", "py", "js", "ts", "c", "cpp", "h", "m", "rs", "go", "rb", "java", "kt": return "chevron.left.forwardslash.chevron.right"
        case "html", "css", "xml", "json", "yaml", "yml", "toml": return "doc.text"
        case "zip", "tar", "gz", "bz2", "xz", "rar", "7z": return "doc.zipper"
        case "app", "exe", "dmg", "pkg", "deb", "rpm": return "app"
        case "sh", "bash", "zsh", "bat", "cmd": return "terminal"
        case "doc", "docx": return "doc.text"
        case "xls", "xlsx", "csv": return "tablecells"
        case "ppt", "pptx", "key": return "rectangle.split.3x3"
        default: return "doc"
        }
    }

    static func color(for item: ArchiveItem) -> Color {
        if item.isDirectory { return .accentColor }
        let ext = (item.name as NSString).pathExtension.lowercased()
        switch ext {
        case "jpg", "jpeg", "png", "gif", "bmp", "tiff", "svg", "webp", "heic": return .orange
        case "mp3", "wav", "aac", "m4a", "flac": return .pink
        case "mp4", "mov", "avi", "mkv": return .purple
        case "zip", "tar", "gz", "bz2", "xz", "rar", "7z": return .green
        case "swift", "py", "js", "ts", "c", "cpp", "rs", "go": return .blue
        default: return .secondary
        }
    }

    static func formatSize(_ bytes: Int64) -> String {
        ByteCountFormatter.string(fromByteCount: bytes, countStyle: .file)
    }
}
