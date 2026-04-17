import Foundation

enum BatchOperationService {
    static func run(
        jobs: inout [BatchJob],
        operation: BatchOperationType,
        destinationURL: URL? = nil,
        onUpdate: @escaping (Int, BatchJob) -> Void
    ) async {
        for idx in jobs.indices {
            jobs[idx].status = .running
            onUpdate(idx, jobs[idx])

            let url = jobs[idx].archiveURL
            do {
                switch operation {
                case .test:
                    let result = try await ArchiveService.testArchive(at: url, password: nil)
                    jobs[idx].status = result.success ? .success : .failed("Archive has errors")

                case .extract:
                    let dest = destinationURL ?? url.deletingLastPathComponent()
                        .appendingPathComponent(url.deletingPathExtension().lastPathComponent)
                    let opts = ExtractOptions(destinationURL: dest, overwriteExisting: true)
                    try await ArchiveService.extract(url: url, options: opts)
                    jobs[idx].status = .success

                case .delete:
                    try FileManager.default.removeItem(at: url)
                    jobs[idx].status = .success
                }
            } catch {
                jobs[idx].status = .failed(error.localizedDescription)
            }
            onUpdate(idx, jobs[idx])
        }
    }
}
