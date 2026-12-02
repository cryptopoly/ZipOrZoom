import Foundation
import QuickLookUI

/// Data-based Quick Look preview: lists an archive's contents as HTML.
/// Listing runs the 7zz copied into this extension's own bundle
/// (Contents/MacOS/7zz; QuickLook.entitlements allows running it), under the
/// limits in ListingLimits.
/// Compiled together with Sources/ArchiveListing by build-mac-extensions.sh.
@objc(PreviewProvider)
final class PreviewProvider: QLPreviewProvider, QLPreviewingController {

    func providePreview(for request: QLFilePreviewRequest) async throws -> QLPreviewReply {
        let url = request.fileURL
        return QLPreviewReply(dataOfContentType: .html, contentSize: CGSize(width: 720, height: 800)) { reply in
            reply.title = url.lastPathComponent
            reply.stringEncoding = .utf8
            let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize).map(Int64.init)
            let listing = ArchiveLister.list(url, sevenZip: Bundle.main.url(forAuxiliaryExecutable: "7zz"))
            let html = PreviewHTML.render(fileName: url.lastPathComponent, archiveSize: size, listing: listing)
            return Data(html.utf8)
        }
    }
}
