import SwiftUI

struct PasswordPromptView: View {
    @Binding var password: String?
    let onSubmit: () -> Void
    @State private var input = ""
    @Environment(\.dismiss) var dismiss
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "lock.fill")
                .font(.system(size: 40))
                .foregroundColor(.accentColor)

            Text("Password Protected Archive")
                .font(.headline)

            Text("Enter the password to open this archive")
                .font(.callout)
                .foregroundColor(.secondary)

            SecureField("Password", text: $input)
                .textFieldStyle(.roundedBorder)
                .frame(width: 260)
                .focused($focused)
                .onSubmit {
                    guard !input.isEmpty else { return }
                    password = input
                    dismiss()
                    onSubmit()
                }

            HStack(spacing: 12) {
                Button("Cancel") {
                    password = nil
                    dismiss()
                }
                .keyboardShortcut(.cancelAction)

                Button("OK") {
                    guard !input.isEmpty else { return }
                    password = input
                    dismiss()
                    onSubmit()
                }
                .disabled(input.isEmpty)
                .keyboardShortcut(.defaultAction)
            }
        }
        .padding(24)
        .frame(width: 340)
        .onAppear { focused = true }
    }
}
