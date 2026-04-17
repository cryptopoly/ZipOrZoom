import SwiftUI

@MainActor
class BatchOperationViewModel: ObservableObject {
    @Published var jobs: [BatchJob] = []
    @Published var operation: BatchOperationType = .test
    @Published var isRunning: Bool = false
    @Published var destinationURL: URL? = nil
    @Published var statusMessage: String = "Add archives to begin"

    @Published var showSaveRecipePrompt: Bool = false
    @Published var recipeName: String = ""

    var canStart: Bool { !jobs.isEmpty && !isRunning }

    func addArchives() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        if panel.runModal() == .OK {
            let newURLs = panel.urls.filter { url in !jobs.contains(where: { $0.archiveURL == url }) }
            jobs.append(contentsOf: newURLs.map { BatchJob(archiveURL: $0) })
        }
    }

    func chooseDestination() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        if panel.runModal() == .OK { destinationURL = panel.url }
    }

    func remove(at offsets: IndexSet) {
        jobs.remove(atOffsets: offsets)
    }

    func clearAll() {
        jobs.removeAll()
        statusMessage = "Add archives to begin"
    }

    func start() async {
        guard canStart else { return }
        isRunning = true
        // Reset all to pending
        for idx in jobs.indices { jobs[idx].status = .pending }
        statusMessage = "Running…"

        // Use a local copy so we don't pass actor-isolated inout across an await boundary
        var localJobs = jobs
        await BatchOperationService.run(
            jobs: &localJobs,
            operation: operation,
            destinationURL: destinationURL
        ) { [weak self] idx, job in
            Task { @MainActor [weak self] in
                guard let self else { return }
                if idx < self.jobs.count { self.jobs[idx] = job }
            }
        }

        let succeeded = jobs.filter { if case .success = $0.status { return true }; return false }.count
        let failed    = jobs.filter { if case .failed  = $0.status { return true }; return false }.count
        statusMessage = "\(succeeded) succeeded, \(failed) failed"
        isRunning = false
    }

    // MARK: - Recipes

    func saveAsRecipe(name: String) {
        let recipe = BatchRecipe(
            name: name,
            operationType: operation,
            destinationPath: destinationURL?.path
        )
        BatchRecipeStore.shared.add(recipe)
    }

    func loadRecipe(_ recipe: BatchRecipe) {
        operation = recipe.operationType
        destinationURL = recipe.destinationURL
    }
}
