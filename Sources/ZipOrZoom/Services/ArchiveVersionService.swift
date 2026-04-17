import Foundation

struct ArchiveVersion: Identifiable {
    let id = UUID()
    let url: URL
    let creationDate: Date
    let size: Int64
    var itemCount: Int? = nil
    var isCurrentVersion: Bool = false
}

enum ArchiveVersionService {
    static func findVersions(for archiveURL: URL) async -> [ArchiveVersion] {
        let parent = archiveURL.deletingLastPathComponent()
        let baseName = archiveURL.deletingPathExtension().lastPathComponent
        let ext = archiveURL.pathExtension

        guard let contents = try? FileManager.default.contentsOfDirectory(
            at: parent,
            includingPropertiesForKeys: [.creationDateKey, .fileSizeKey]
        ) else { return [] }

        var versions: [ArchiveVersion] = []
        for url in contents {
            // Match files with same extension and similar base name
            guard url.pathExtension.lowercased() == ext.lowercased() else { continue }
            let candidateName = url.deletingPathExtension().lastPathComponent
            guard nameMatches(candidate: candidateName, base: baseName) else { continue }

            guard let resourceValues = try? url.resourceValues(forKeys: [.creationDateKey, .fileSizeKey]),
                  let created = resourceValues.creationDate,
                  let size = resourceValues.fileSize else { continue }

            versions.append(ArchiveVersion(
                url: url,
                creationDate: created,
                size: Int64(size),
                isCurrentVersion: url.path == archiveURL.path
            ))
        }
        return versions.sorted { $0.creationDate > $1.creationDate }
    }

    /// Returns true if candidate matches base name patterns like:
    /// "backup", "backup_2026-01-01", "backup v2", "backup (1)", "backup_old"
    private static func nameMatches(candidate: String, base: String) -> Bool {
        if candidate == base { return true }
        if candidate.hasPrefix(base + "_") { return true }
        if candidate.hasPrefix(base + " ") { return true }
        if candidate.hasPrefix(base + "-") { return true }
        if candidate.hasPrefix(base + "(") { return true }
        return false
    }
}
