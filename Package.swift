// swift-tools-version: 5.9
// Shared code for the macOS Finder and Quick Look extensions that ship inside
// the Electron app. The extensions themselves are built by
// electron-app/scripts/build-mac-extensions.sh; this package exists so the
// shared code can be tested with `swift test`.
import PackageDescription

let package = Package(
    name: "ArchiveListing",
    platforms: [
        .macOS(.v12)
    ],
    products: [
        .library(name: "ArchiveListing", targets: ["ArchiveListing"])
    ],
    targets: [
        .target(
            name: "ArchiveListing",
            path: "Sources/ArchiveListing"
        ),
        .testTarget(
            name: "ArchiveListingTests",
            dependencies: ["ArchiveListing"],
            path: "Tests/ArchiveListingTests"
        )
    ]
)
