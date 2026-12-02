import Foundation

enum SourcePaths {
    /// The deepest folder containing every source, and each source's path
    /// relative to it. Sources from one folder keep plain names ("a.txt");
    /// sources from different folders keep enough of their path to stay
    /// distinct ("one/a.txt", "two/a.txt") instead of being dropped.
    static func relativeToCommonParent(_ sources: [URL]) -> (base: URL, relativePaths: [String]) {
        let components = sources.map { $0.standardizedFileURL.pathComponents }
        var common = Array(components.first?.dropLast() ?? [])
        for parts in components.dropFirst() {
            let parent = parts.dropLast()
            var length = 0
            while length < common.count, length < parent.count, common[length] == parent[length] { length += 1 }
            common = Array(common.prefix(length))
        }
        let base = URL(fileURLWithPath: NSString.path(withComponents: common.isEmpty ? ["/"] : common), isDirectory: true)
        let relative = components.map { $0.dropFirst(max(common.count, 1)).joined(separator: "/") }
        return (base, relative)
    }
}
