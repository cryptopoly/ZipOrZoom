import SwiftUI

struct BatchOperationView: View {
    @StateObject private var vm = BatchOperationViewModel()
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Batch Operations")
                .font(.title2).bold()

            // Operation picker
            HStack {
                Text("Operation:")
                    .frame(width: 90, alignment: .trailing)
                Picker("", selection: $vm.operation) {
                    ForEach(BatchOperationType.allCases) { op in
                        Label(op.rawValue, systemImage: op.icon).tag(op)
                    }
                }
                .labelsHidden()
                .pickerStyle(.segmented)
            }

            // Destination for extract
            if vm.operation == .extract {
                HStack {
                    Text("Extract to:")
                        .frame(width: 90, alignment: .trailing)
                    Text(vm.destinationURL?.path ?? "Same folder as each archive")
                        .lineLimit(1).truncationMode(.middle)
                        .foregroundColor(vm.destinationURL != nil ? .primary : .secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button("Browse…") { vm.chooseDestination() }
                }
            }

            // Archive list
            GroupBox("Archives") {
                VStack(spacing: 4) {
                    List {
                        ForEach(vm.jobs) { job in
                            HStack {
                                statusIcon(job.status)
                                Text(job.archiveName).lineLimit(1)
                                Spacer()
                                Text(job.status.label)
                                    .font(.caption)
                                    .foregroundColor(statusColor(job.status))
                            }
                        }
                        .onDelete(perform: vm.remove)
                    }
                    .frame(minHeight: 100, maxHeight: 250)

                    HStack {
                        Button("Add Archives…") { vm.addArchives() }
                        Button("Clear") { vm.clearAll() }.disabled(vm.jobs.isEmpty)
                        Spacer()
                        Text("\(vm.jobs.count) archive(s)").font(.caption).foregroundColor(.secondary)
                    }
                }
                .padding(4)
            }

            // Recipes
            HStack(spacing: 8) {
                if !BatchRecipeStore.shared.recipes.isEmpty {
                    Menu("Load Recipe") {
                        ForEach(BatchRecipeStore.shared.recipes) { recipe in
                            Button(recipe.name) { vm.loadRecipe(recipe) }
                        }
                    }
                    .fixedSize()
                }
                Button("Save as Recipe\u{2026}") {
                    vm.recipeName = ""
                    vm.showSaveRecipePrompt = true
                }
                .popover(isPresented: $vm.showSaveRecipePrompt) {
                    VStack(spacing: 12) {
                        Text("Save Recipe").font(.headline)
                        TextField("Recipe name", text: $vm.recipeName)
                            .textFieldStyle(.roundedBorder)
                            .frame(width: 200)
                        HStack {
                            Button("Cancel") { vm.showSaveRecipePrompt = false }
                            Button("Save") {
                                guard !vm.recipeName.isEmpty else { return }
                                vm.saveAsRecipe(name: vm.recipeName)
                                vm.showSaveRecipePrompt = false
                            }
                            .keyboardShortcut(.defaultAction)
                            .disabled(vm.recipeName.isEmpty)
                        }
                    }
                    .padding()
                }
                Spacer()
            }

            // Status
            Text(vm.statusMessage).font(.caption).foregroundColor(.secondary)

            if vm.isRunning {
                ProgressView().controlSize(.small)
            }

            // Buttons
            HStack {
                Spacer()
                Button("Close") { dismiss() }
                Button("Start") { Task { await vm.start() } }
                    .disabled(!vm.canStart)
                    .keyboardShortcut(.defaultAction)
            }
        }
        .padding(20)
        .frame(minWidth: 540, minHeight: 420)
    }

    @ViewBuilder
    private func statusIcon(_ status: BatchJobStatus) -> some View {
        switch status {
        case .pending:
            Image(systemName: "circle").foregroundColor(.secondary)
        case .running:
            ProgressView().controlSize(.mini)
        case .success:
            Image(systemName: "checkmark.circle.fill").foregroundColor(.green)
        case .failed:
            Image(systemName: "xmark.circle.fill").foregroundColor(.red)
        }
    }

    private func statusColor(_ status: BatchJobStatus) -> Color {
        switch status {
        case .success: return .green
        case .failed:  return .red
        case .running: return .blue
        default:       return .secondary
        }
    }
}
