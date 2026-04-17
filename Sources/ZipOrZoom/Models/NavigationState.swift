import Foundation

struct NavigationState {
    var currentPath: String = ""
    var history: [String] = [""]
    var historyIndex: Int = 0

    var canGoBack: Bool { historyIndex > 0 }
    var canGoForward: Bool { historyIndex < history.count - 1 }
    var canGoUp: Bool { !currentPath.isEmpty }

    mutating func navigate(to path: String) {
        if historyIndex < history.count - 1 {
            history = Array(history[...historyIndex])
        }
        history.append(path)
        historyIndex = history.count - 1
        currentPath = path
    }

    mutating func goBack() {
        guard canGoBack else { return }
        historyIndex -= 1
        currentPath = history[historyIndex]
    }

    mutating func goForward() {
        guard canGoForward else { return }
        historyIndex += 1
        currentPath = history[historyIndex]
    }

    mutating func goUp() {
        guard canGoUp else { return }
        let trimmed = currentPath.hasSuffix("/") ? String(currentPath.dropLast()) : currentPath
        if let lastSlash = trimmed.lastIndex(of: "/") {
            navigate(to: String(trimmed[...lastSlash]))
        } else {
            navigate(to: "")
        }
    }

    var pathComponents: [(name: String, fullPath: String)] {
        guard !currentPath.isEmpty else { return [] }
        let parts = currentPath.split(separator: "/", omittingEmptySubsequences: true)
        var result: [(name: String, fullPath: String)] = []
        var accumulated = ""
        for part in parts {
            accumulated += String(part) + "/"
            result.append((name: String(part), fullPath: accumulated))
        }
        return result
    }

    mutating func reset() {
        currentPath = ""
        history = [""]
        historyIndex = 0
    }
}
