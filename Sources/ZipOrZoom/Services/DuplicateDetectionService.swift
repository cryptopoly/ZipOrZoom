import Foundation
import CryptoKit

struct DuplicateGroup: Identifiable {
    let id = UUID()
    let urls: [URL]
    let size: Int64
    var fingerprint: String
}

enum DuplicateDetectionService {
    /// Returns groups of duplicate files (same size + same SHA-256 of first 512 KB).
    static func findDuplicates(in urls: [URL]) async -> [DuplicateGroup] {
        guard urls.count > 1 else { return [] }

        // 1. Group by file size first (cheap)
        var bySize: [Int64: [URL]] = [:]
        for url in urls {
            guard let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
                  let size = attrs[.size] as? Int64, size > 0 else { continue }
            bySize[size, default: []].append(url)
        }

        // 2. For size-collision groups, compute partial hash
        var groups: [DuplicateGroup] = []
        for (size, candidates) in bySize where candidates.count > 1 {
            var byHash: [String: [URL]] = [:]
            for url in candidates {
                let hash = partialHash(url: url)
                byHash[hash, default: []].append(url)
            }
            for (hash, dupes) in byHash where dupes.count > 1 {
                groups.append(DuplicateGroup(urls: dupes, size: size, fingerprint: hash))
            }
        }

        return groups.sorted { $0.size > $1.size }
    }

    private static func partialHash(url: URL) -> String {
        guard let handle = try? FileHandle(forReadingFrom: url) else { return UUID().uuidString }
        let data = handle.readData(ofLength: 512 * 1024)
        handle.closeFile()
        let digest = SHA256.hash(data: data)
        return digest.map { String(format: "%02x", $0) }.joined()
    }
}
