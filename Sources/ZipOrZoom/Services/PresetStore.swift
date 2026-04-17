import Foundation
import Combine

class PresetStore: ObservableObject {
    static let shared = PresetStore()

    @Published var presets: [CompressionPreset] = []

    private let key = "com.ziporzoom.presets"
    private let defaults = AppGroupContainer.sharedDefaults

    init() {
        load()
        if presets.isEmpty {
            presets = CompressionPreset.defaultPresets
            save()
        }
    }

    func save() {
        if let data = try? JSONEncoder().encode(presets) {
            defaults.set(data, forKey: key)
        }
    }

    func add(_ preset: CompressionPreset) {
        presets.append(preset)
        save()
    }

    func update(_ preset: CompressionPreset) {
        if let idx = presets.firstIndex(where: { $0.id == preset.id }) {
            presets[idx] = preset
            save()
        }
    }

    func delete(at offsets: IndexSet) {
        presets.remove(atOffsets: offsets)
        save()
    }

    func delete(_ preset: CompressionPreset) {
        presets.removeAll { $0.id == preset.id }
        save()
    }

    private func load() {
        guard let data = defaults.data(forKey: key),
              let decoded = try? JSONDecoder().decode([CompressionPreset].self, from: data) else {
            return
        }
        presets = decoded
    }
}
