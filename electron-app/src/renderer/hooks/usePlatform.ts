import { useSyncExternalStore } from 'react';
import { isMacPlatform, sizeBaseFor } from '../utils/format';

/** Best guess before main answers: the user agent names macOS as "Macintosh". */
let platform: string =
  typeof navigator !== 'undefined' && /Mac/i.test(navigator.userAgent) ? 'darwin' : 'other';
const listeners = new Set<() => void>();
let requested = false;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!requested && typeof window !== 'undefined' && window.api?.getPlatform) {
    requested = true;
    void window.api.getPlatform().then((value) => {
      if (typeof value === 'string' && value && value !== 'browser' && value !== platform) {
        platform = value;
        listeners.forEach((notify) => notify());
      }
    }).catch(() => {});
  }
  return () => listeners.delete(listener);
}

export function currentPlatform(): string {
  return platform;
}

export function usePlatform(): { platform: string; isMac: boolean; sizeBase: 1000 | 1024 } {
  const value = useSyncExternalStore(subscribe, currentPlatform);
  return { platform: value, isMac: isMacPlatform(value), sizeBase: sizeBaseFor(value) };
}
