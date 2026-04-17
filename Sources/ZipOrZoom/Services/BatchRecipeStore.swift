import Foundation
import Combine

class BatchRecipeStore: ObservableObject {
    static let shared = BatchRecipeStore()

    @Published var recipes: [BatchRecipe] = []

    private let key = "com.ziporzoom.batchRecipes"
    private let defaults = AppGroupContainer.sharedDefaults

    init() { load() }

    func add(_ recipe: BatchRecipe) {
        recipes.append(recipe)
        save()
    }

    func delete(at offsets: IndexSet) {
        recipes.remove(atOffsets: offsets)
        save()
    }

    func delete(_ recipe: BatchRecipe) {
        recipes.removeAll { $0.id == recipe.id }
        save()
    }

    private func save() {
        if let data = try? JSONEncoder().encode(recipes) {
            defaults.set(data, forKey: key)
        }
    }

    private func load() {
        guard let data = defaults.data(forKey: key),
              let decoded = try? JSONDecoder().decode([BatchRecipe].self, from: data) else { return }
        recipes = decoded
    }
}
