import Foundation

enum SFXService {

    /// Create a self-extracting shell script from a ZIP archive
    static func createSFX(from archiveURL: URL, outputURL: URL, title: String = "ZipOrZoom Archive") throws {
        // Sanitize title: strip any characters that could inject into bash
        let safeTitle = title
            .replacingOccurrences(of: "\\", with: "")
            .replacingOccurrences(of: "\"", with: "")
            .replacingOccurrences(of: "'", with: "")
            .replacingOccurrences(of: "`", with: "")
            .replacingOccurrences(of: "$", with: "")
            .replacingOccurrences(of: "\n", with: " ")
            .replacingOccurrences(of: ";", with: "")
            .replacingOccurrences(of: "|", with: "")
            .replacingOccurrences(of: "&", with: "")
            .replacingOccurrences(of: "(", with: "")
            .replacingOccurrences(of: ")", with: "")
            .prefix(200)

        let scriptHeader = """
        #!/bin/bash
        # Self-extracting archive created by ZipOrZoom
        set -e
        SFX_TITLE='\(safeTitle)'
        echo ""
        echo "=== $SFX_TITLE ==="
        echo "Self-Extracting Archive created by ZipOrZoom"
        echo ""

        DEST="${1:-.}"
        echo "Extracting to: $DEST"
        echo ""

        ARCHIVE_START=$(awk '/^__ARCHIVE_BELOW__$/ {print NR + 1; exit 0; }' "$0")
        TEMP_DIR=$(mktemp -d)
        trap 'rm -rf "$TEMP_DIR"' EXIT

        tail -n+$ARCHIVE_START "$0" > "$TEMP_DIR/archive.zip"
        unzip -o "$TEMP_DIR/archive.zip" -d "$DEST"

        echo ""
        echo "Extraction complete."
        exit 0
        __ARCHIVE_BELOW__\n
        """

        guard let scriptData = scriptHeader.data(using: .utf8) else {
            throw ArchiveError.creationFailed("Failed to encode SFX script header")
        }
        let archiveData = try Data(contentsOf: archiveURL)

        var combined = scriptData
        combined.append(archiveData)
        try combined.write(to: outputURL)

        // Make executable
        try FileManager.default.setAttributes(
            [.posixPermissions: 0o755],
            ofItemAtPath: outputURL.path
        )
    }
}
