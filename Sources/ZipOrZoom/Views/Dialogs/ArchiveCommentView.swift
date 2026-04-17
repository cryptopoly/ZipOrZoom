import SwiftUI

struct ArchiveCommentView: View {
    @Binding var comment: String
    let archiveName: String
    @Environment(\.dismiss) var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Archive Comment")
                .font(.title2).bold()

            Text(archiveName)
                .font(.subheadline)
                .foregroundColor(.secondary)

            TextEditor(text: $comment)
                .font(.system(.body, design: .monospaced))
                .frame(minHeight: 120)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.secondary.opacity(0.3)))

            if comment.isEmpty {
                Text("No comment embedded in this archive.")
                    .font(.caption)
                    .foregroundColor(.secondary)
            }

            HStack {
                Spacer()
                Button("Close") { dismiss() }
                    .keyboardShortcut(.cancelAction)
            }
        }
        .padding(20)
        .frame(width: 460)
    }
}
