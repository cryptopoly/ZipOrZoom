import Foundation

/// Builds the `ziporzoom://` URLs the Finder extension uses to hand a
/// selection to the app. The extension never does archive work itself.
/// Format: `ziporzoom://<action>?path=<abs path>&path=...`
public enum HandOffURL {
    public enum Action: String, Sendable {
        case compress
        case extract
        case open
    }

    /// Characters left unescaped in a path value. Everything else, including
    /// `&`, `=`, `+`, `#`, `%` and spaces, is percent-encoded so any file name
    /// round-trips through URLSearchParams on the Electron side.
    private static let allowed: CharacterSet = {
        var set = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
        set.insert(charactersIn: "-._~/")
        return set
    }()

    public static func make(_ action: Action, paths: [String]) -> URL? {
        guard !paths.isEmpty else { return nil }
        var query: [String] = []
        for path in paths {
            guard path.hasPrefix("/"), let encoded = path.addingPercentEncoding(withAllowedCharacters: allowed) else {
                return nil
            }
            query.append("path=\(encoded)")
        }
        return URL(string: "ziporzoom://\(action.rawValue)?\(query.joined(separator: "&"))")
    }
}
