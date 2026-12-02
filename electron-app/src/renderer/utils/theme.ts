import { useSyncExternalStore } from 'react';

export type ThemePreference = 'system' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';

const STORAGE_KEY = 'ziporzoom-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export function normalizeTheme(value: unknown): ThemePreference {
  return value === 'dark' || value === 'light' ? value : 'system';
}

/** No data-theme attribute means the CSS follows prefers-color-scheme live. */
export function applyTheme(preference: ThemePreference): void {
  if (typeof document !== 'undefined') {
    if (preference === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', preference);
  }
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // localStorage unavailable: the attribute is already applied.
  }
}

export function savedTheme(): ThemePreference {
  try {
    return normalizeTheme(localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'system';
  }
}

function systemIsDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(DARK_QUERY).matches
    : true;
}

function subscribeSystem(listener: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

/** The theme actually on screen, updating live when the OS appearance changes. */
export function useResolvedTheme(preference: ThemePreference): ResolvedTheme {
  const dark = useSyncExternalStore(subscribeSystem, systemIsDark);
  return preference === 'system' ? (dark ? 'dark' : 'light') : preference;
}
