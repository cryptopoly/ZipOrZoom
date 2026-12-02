import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/global.css';

import { applyTheme, savedTheme } from './utils/theme';

// Apply the last theme before React renders, to avoid a flash.
applyTheme(savedTheme());

// Browser-only fallback when the Electron preload bridge is absent (e.g. `vite` dev preview).
// In packaged builds this branch is never taken because preload installs window.api.
if (typeof window !== 'undefined' && !(window as any).api) {
  const noop = () => {};
  const asyncNoop = async () => undefined;
  (window as any).api = new Proxy({}, {
    get(_target, prop: string) {
      if (prop === 'onFileOpened' || prop === 'onMenuCommand') {
        return (_cb: unknown) => noop;
      }
      if (prop === 'getPreferences') {
        return async () => {
          try {
            return { theme: localStorage.getItem('ziporzoom-theme') ?? 'system' };
          } catch {
            return { theme: 'system' };
          }
        };
      }
      if (prop === 'savePreferences') {
        return async (prefs: { theme?: string }) => {
          try {
            if (prefs?.theme === 'light' || prefs?.theme === 'dark' || prefs?.theme === 'system') {
              localStorage.setItem('ziporzoom-theme', prefs.theme);
            }
          } catch {
            // ignore
          }
        };
      }
      if (prop === 'getHistory' || prop === 'getWatchRules' || prop === 'getWatchActivity') {
        return async () => [];
      }
      if (prop === 'getPlatform') {
        return async () => 'browser';
      }
      if (prop === 'getAppVersion') {
        return async () => '0.0-preview';
      }
      if (prop === 'getToolStatus') {
        return async () => ({});
      }
      return asyncNoop;
    },
  });
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element not found');
}

const root = createRoot(container);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
