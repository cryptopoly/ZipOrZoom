import Foundation
import UniformTypeIdentifiers
import CoreServices

struct Failure: Codable {
    let extensionName: String
    let code: Int32

    enum CodingKeys: String, CodingKey {
        case extensionName = "extension"
        case code
    }
}

struct ResultPayload: Codable {
    let bundleID: String
    let updated: [String: String]
    let unresolved: [String]
    let failures: [Failure]
}

let arguments = CommandLine.arguments
guard arguments.count >= 3 else {
    fputs("Usage: SetDefaultArchiveHandler <bundle-id> <extension> [extension...]\n", stderr)
    exit(64)
}

let bundleID = arguments[1]
let extensions = Array(arguments.dropFirst(2))

var updated: [String: String] = [:]
var unresolved: [String] = []
var failures: [Failure] = []

for extensionName in extensions {
    guard let contentType = UTType(filenameExtension: extensionName) else {
        unresolved.append(extensionName)
        continue
    }

    let status = LSSetDefaultRoleHandlerForContentType(
        contentType.identifier as CFString,
        .all,
        bundleID as CFString
    )

    if status == noErr {
        updated[extensionName] = contentType.identifier
    } else {
        failures.append(Failure(extensionName: extensionName, code: status))
    }
}

let payload = ResultPayload(
    bundleID: bundleID,
    updated: updated,
    unresolved: unresolved,
    failures: failures
)

let encoder = JSONEncoder()
encoder.outputFormatting = [.sortedKeys]
let data = try encoder.encode(payload)
FileHandle.standardOutput.write(data)
FileHandle.standardOutput.write(Data("\n".utf8))

if failures.isEmpty || !updated.isEmpty {
    exit(0)
}

exit(1)
