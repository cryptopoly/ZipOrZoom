import { BrowserWindow, nativeTheme } from 'electron';

export type ThemePreference = 'system' | 'dark' | 'light';

/** Match --bg-primary in the renderer so a new or resized window never flashes the wrong colour. */
export const WINDOW_BACKGROUND = { dark: '#15141c', light: '#ffffff' } as const;

export function normalizeThemePreference(value: unknown): ThemePreference {
  return value === 'dark' || value === 'light' ? value : 'system';
}

export function windowBackgroundColor(): string {
  return nativeTheme.shouldUseDarkColors ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light;
}

function updateWindowBackgrounds(): void {
  const color = windowBackgroundColor();
  for (const window of BrowserWindow.getAllWindows()) {
    window.setBackgroundColor(color);
  }
}

/**
 * Drives native menus, dialogs and the renderer's prefers-color-scheme from the
 * user's choice; 'system' follows the OS live.
 */
export function applyThemePreference(value: unknown): void {
  nativeTheme.themeSource = normalizeThemePreference(value);
  updateWindowBackgrounds();
}

let watching = false;

export function watchSystemTheme(): void {
  if (watching) return;
  watching = true;
  nativeTheme.on('updated', updateWindowBackgrounds);
}
