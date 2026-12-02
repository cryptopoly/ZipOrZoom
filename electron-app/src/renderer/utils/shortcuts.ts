/**
 * Menu accelerators, copied from the application menu in src/main/index.ts.
 * test/rendererLogic.test.ts fails if the two drift apart.
 */
export const ACCELERATORS = {
  newArchive: 'CmdOrCtrl+N',
  openArchive: 'CmdOrCtrl+O',
  closeArchive: 'CmdOrCtrl+W',
  revealArchive: 'Shift+CmdOrCtrl+R',
  preferences: 'CmdOrCtrl+,',
  addFiles: 'Shift+CmdOrCtrl+A',
  extract: 'CmdOrCtrl+E',
  testArchive: 'CmdOrCtrl+T',
  find: 'CmdOrCtrl+F',
  archiveInfo: 'Shift+CmdOrCtrl+I',
  flatView: 'Shift+CmdOrCtrl+L',
  helpGuide: 'Shift+CmdOrCtrl+/',
  keyboardShortcuts: 'CmdOrCtrl+/',
} as const;

export type ShortcutName = keyof typeof ACCELERATORS;

/** File-list keys (handled in FileList.tsx), worded per platform. */
export function listShortcuts(mac: boolean): [string, string][] {
  return [
    ['Move selection', '↑ / ↓'],
    ['Extend selection', mac ? '⇧↑ / ⇧↓ or ⇧-click' : 'Shift+↑ / Shift+↓ or Shift+click'],
    ['First / last item', 'Home / End'],
    ['Open folder or view file', mac ? 'Return or ⌘↓' : 'Enter'],
    ['Enclosing folder', mac ? '⌫ or ⌘↑' : 'Backspace'],
    ['Preview selected file', 'Space'],
    ['Select all', mac ? '⌘A' : 'Ctrl+A'],
    ['Add or remove one item', mac ? '⌘-click' : 'Ctrl+click'],
    ['Actions menu', mac ? 'Control-click' : 'Shift+F10 or Menu key'],
    ['Clear selection', 'Esc'],
  ];
}
