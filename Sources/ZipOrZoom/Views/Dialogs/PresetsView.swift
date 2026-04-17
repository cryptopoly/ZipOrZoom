import SwiftUI

struct PresetsView: View {
    @StateObject private var vm = PresetsViewModel()
    @ObservedObject var createVM: CreateArchiveViewModel
    @Environment(\.dismiss) var dismiss
    @State private var showSaveSheet = false
    @State private var newName = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text("Compression Presets")
                    .font(.title2).bold()
                Spacer()
            }
            .padding([.horizontal, .top], 20)
            .padding(.bottom, 12)

            List {
                ForEach(vm.presets) { preset in
                    HStack {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(preset.name).fontWeight(.medium)
                            HStack(spacing: 6) {
                                Badge(preset.format.displayName, color: .blue)
                                Badge("Level \(preset.compressionLevel)", color: .gray)
                                if preset.solidArchive { Badge("Solid", color: .purple) }
                                if preset.recoveryRecordPercent != nil { Badge("Recovery", color: .orange) }
                            }
                        }
                        Spacer()
                        Button("Apply") {
                            vm.apply(preset, to: createVM)
                            dismiss()
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.small)
                    }
                    .padding(.vertical, 4)
                }
                .onDelete(perform: vm.delete)
            }
            .frame(minHeight: 200)

            Divider()
            HStack {
                Button("Save Current Settings…") { showSaveSheet = true }
                Spacer()
                Button("Done") { dismiss() }
                    .keyboardShortcut(.defaultAction)
            }
            .padding(16)
        }
        .frame(width: 480)
        .sheet(isPresented: $showSaveSheet) {
            VStack(spacing: 16) {
                Text("Save Preset").font(.headline)
                TextField("Preset name", text: $newName)
                    .textFieldStyle(.roundedBorder)
                HStack {
                    Button("Cancel") { showSaveSheet = false }
                    Spacer()
                    Button("Save") {
                        if !newName.isEmpty {
                            vm.saveFromViewModel(createVM, name: newName)
                            newName = ""
                            showSaveSheet = false
                        }
                    }
                    .disabled(newName.isEmpty)
                    .keyboardShortcut(.defaultAction)
                }
            }
            .padding(20)
            .frame(width: 320)
        }
    }
}

private struct Badge: View {
    let text: String
    let color: Color
    init(_ text: String, color: Color) { self.text = text; self.color = color }
    var body: some View {
        Text(text)
            .font(.caption2)
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(color.opacity(0.2))
            .foregroundColor(color)
            .cornerRadius(4)
    }
}
