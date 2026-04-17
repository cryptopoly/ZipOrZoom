import Foundation

struct BatchRecipe: Codable, Identifiable, Equatable {
    var id: UUID = UUID()
    var name: String
    var operationType: BatchOperationType
    var destinationPath: String?

    var destinationURL: URL? {
        guard let path = destinationPath else { return nil }
        return URL(fileURLWithPath: path)
    }
}
