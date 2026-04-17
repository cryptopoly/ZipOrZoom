import SwiftUI

struct AddressBarView: View {
    @EnvironmentObject var vm: ArchiveBrowserViewModel
    @State private var isEditingPath = false
    @State private var editText = ""
    @State private var highlightSearch = false
    @FocusState private var pathFieldFocused: Bool
    @FocusState private var searchFieldFocused: Bool

    var body: some View {
        HStack(spacing: 6) {
            // Navigation buttons
            Button(action: { vm.goBack() }) {
                Image(systemName: "chevron.left")
                    .font(.system(size: 12, weight: .semibold))
            }
            .buttonStyle(.plain)
            .disabled(!vm.navigation.canGoBack)
            .help("Back")

            Button(action: { vm.goForward() }) {
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
            }
            .buttonStyle(.plain)
            .disabled(!vm.navigation.canGoForward)
            .help("Forward")

            Button(action: { vm.goUp() }) {
                Image(systemName: "chevron.up")
                    .font(.system(size: 12, weight: .semibold))
            }
            .buttonStyle(.plain)
            .disabled(!vm.navigation.canGoUp)
            .help("Up")

            // Path / breadcrumb bar
            if isEditingPath {
                TextField("Path", text: $editText)
                    .textFieldStyle(.roundedBorder)
                    .font(.system(size: 12))
                    .focused($pathFieldFocused)
                    .onSubmit {
                        vm.navigateTo(path: editText)
                        isEditingPath = false
                    }
                    .onExitCommand {
                        isEditingPath = false
                    }
            } else {
                breadcrumbBar
                    .onTapGesture(count: 2) {
                        editText = vm.navigation.currentPath
                        isEditingPath = true
                        pathFieldFocused = true
                    }
            }

            Divider().frame(height: 18)

            // Search field
            HStack(spacing: 4) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 11))
                    .foregroundColor(.secondary)
                TextField("Find in archive", text: $vm.searchQuery)
                    .textFieldStyle(.plain)
                    .font(.system(size: 12))
                    .focused($searchFieldFocused)
                if !vm.searchQuery.isEmpty {
                    Button(action: { vm.searchQuery = "" }) {
                        Image(systemName: "xmark.circle.fill")
                            .font(.system(size: 11))
                            .foregroundColor(.secondary)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 6)
            .padding(.vertical, 3)
            .background(Color(nsColor: .controlBackgroundColor))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .stroke(
                        (searchFieldFocused || highlightSearch) ? Color.accentColor.opacity(0.9) : Color.clear,
                        lineWidth: 1.5
                    )
            )
            .cornerRadius(6)
            .frame(width: 200)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .onChange(of: vm.isSearchFocused) { focused in
            if focused {
                searchFieldFocused = true
                withAnimation(.easeOut(duration: 0.18)) {
                    highlightSearch = true
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
                    withAnimation(.easeOut(duration: 0.22)) {
                        highlightSearch = false
                    }
                }
                vm.isSearchFocused = false
            }
        }
    }

    private var breadcrumbBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 2) {
                // Root
                Button {
                    vm.navigateTo(path: "")
                } label: {
                    HStack(spacing: 2) {
                        Image(systemName: "doc.zipper")
                            .font(.system(size: 11))
                        Text(vm.archiveURL?.lastPathComponent ?? "Archive")
                            .font(.system(size: 12))
                    }
                }
                .buttonStyle(.plain)
                .foregroundColor(vm.navigation.currentPath.isEmpty ? .primary : .accentColor)

                ForEach(vm.navigation.pathComponents, id: \.fullPath) { component in
                    Image(systemName: "chevron.right")
                        .font(.system(size: 9))
                        .foregroundColor(.secondary)

                    Button(component.name) {
                        vm.navigateTo(path: component.fullPath)
                    }
                    .buttonStyle(.plain)
                    .font(.system(size: 12))
                    .foregroundColor(component.fullPath == vm.navigation.currentPath ? .primary : .accentColor)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 6)
        .padding(.vertical, 3)
        .background(Color(nsColor: .controlBackgroundColor))
        .cornerRadius(6)
    }
}
