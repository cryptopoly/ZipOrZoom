import SwiftUI

@MainActor
class PresetsViewModel: ObservableObject {
    @Published var isEditing: Bool = false
    @Published var editingPreset: CompressionPreset? = nil
    @Published var newPresetName: String = ""

    let store = PresetStore.shared

    var presets: [CompressionPreset] { store.presets }

    func apply(_ preset: CompressionPreset, to vm: CreateArchiveViewModel) {
        vm.format = preset.format
        vm.compressionLevel = preset.compressionLevel
        vm.password = preset.password ?? ""
        vm.solidArchive = preset.solidArchive
        vm.enableRecoveryRecord = preset.recoveryRecordPercent != nil
        vm.recoveryRecordPercent = preset.recoveryRecordPercent ?? 3
        vm.archiveComment = preset.archiveComment ?? ""
        if let method = preset.sevenZipMethod { vm.sevenZipMethod = method }
        if let dict = preset.dictionarySize { vm.dictionarySize = dict }
        vm.updateMode = preset.updateMode
    }

    func saveFromViewModel(_ vm: CreateArchiveViewModel, name: String) {
        let preset = CompressionPreset(
            name: name,
            format: vm.format,
            compressionLevel: vm.compressionLevel,
            password: vm.password.isEmpty ? nil : vm.password,
            solidArchive: vm.solidArchive,
            recoveryRecordPercent: vm.enableRecoveryRecord ? vm.recoveryRecordPercent : nil,
            archiveComment: vm.archiveComment.isEmpty ? nil : vm.archiveComment,
            sevenZipMethod: vm.sevenZipMethod,
            dictionarySize: vm.dictionarySize,
            splitSizeBytes: nil,
            updateMode: vm.updateMode
        )
        store.add(preset)
    }

    func delete(_ preset: CompressionPreset) {
        store.delete(preset)
    }

    func delete(at offsets: IndexSet) {
        store.delete(at: offsets)
    }
}
