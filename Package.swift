// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "ZipOrZoom",
    platforms: [
        .macOS(.v13)
    ],
    targets: [
        .executableTarget(
            name: "ZipOrZoom",
            path: "Sources/ZipOrZoom"
        ),
        .testTarget(
            name: "ZipOrZoomTests",
            dependencies: ["ZipOrZoom"],
            path: "Tests/ZipOrZoomTests",
            exclude: ["Fixtures"]
        )
    ]
)
