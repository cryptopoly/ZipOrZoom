import SwiftUI
import AppKit

/// A reliable NSTextField wrapper that works properly in macOS SwiftUI sheets.
/// SwiftUI's TextField has a known bug where it doesn't accept input in sheet contexts.
struct EditableTextField: NSViewRepresentable {
    @Binding var text: String
    var placeholder: String = ""
    var becomesFirstResponder: Bool = false

    func makeNSView(context: Context) -> NSTextField {
        let field = NSTextField()
        field.placeholderString = placeholder
        field.stringValue = text
        field.delegate = context.coordinator
        field.isBordered = true
        field.bezelStyle = .roundedBezel
        field.font = .systemFont(ofSize: NSFont.systemFontSize)
        field.cell?.isScrollable = true
        field.cell?.wraps = false
        field.lineBreakMode = .byTruncatingTail
        field.setContentHuggingPriority(.defaultLow, for: .horizontal)

        if becomesFirstResponder {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                field.window?.makeFirstResponder(field)
                field.selectText(nil)
            }
        }

        return field
    }

    func updateNSView(_ nsView: NSTextField, context: Context) {
        if nsView.stringValue != text {
            nsView.stringValue = text
        }
    }

    func makeCoordinator() -> Coordinator {
        Coordinator(self)
    }

    class Coordinator: NSObject, NSTextFieldDelegate {
        var parent: EditableTextField

        init(_ parent: EditableTextField) {
            self.parent = parent
        }

        func controlTextDidChange(_ obj: Notification) {
            if let field = obj.object as? NSTextField {
                parent.text = field.stringValue
            }
        }
    }
}
