import Foundation

struct UpdateManifest: Codable {
    let version: String
    let build: Int
    let releaseNotes: String
    let downloadURL: String
    let sha256: String
    let date: String
}
