/** Pure formatting helpers shared by the renderer. */

/**
 * Byte sizes. macOS (Finder) counts in 1000s; other platforms use 1024s.
 * Units keep their familiar names (KB, MB, GB) in both cases, as Finder and Explorer do.
 */
export function formatSize(bytes: number, base: 1000 | 1024 = 1024): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '--';
  if (bytes < base) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / base;
  let unit = 0;
  while (value >= base && unit < units.length - 1) {
    value /= base;
    unit += 1;
  }
  return `${value.toFixed(unit >= 2 ? 2 : 1)} ${units[unit]}`;
}

export function isMacPlatform(platform: string): boolean {
  return /mac|darwin/i.test(platform);
}

/** Size base for the platform: 1000 on macOS, 1024 elsewhere. */
export function sizeBaseFor(platform: string): 1000 | 1024 {
  return isMacPlatform(platform) ? 1000 : 1024;
}

/**
 * Turns an Electron-style accelerator ("CmdOrCtrl+Shift+E") into the hint users see:
 * "⇧⌘E" on macOS, "Ctrl+Shift+E" elsewhere.
 */
export function formatShortcut(accelerator: string, mac: boolean): string {
  const parts = accelerator.split('+').map((part) => part.trim()).filter(Boolean);
  const key = parts.pop() ?? '';
  const mods = new Set(parts.map((part) => part.toLowerCase()));
  const has = (...names: string[]) => names.some((name) => mods.has(name));
  const keyLabel = key.length === 1 ? key.toUpperCase() : key;

  if (mac) {
    let out = '';
    if (has('ctrl', 'control')) out += '⌃';
    if (has('alt', 'option')) out += '⌥';
    if (has('shift')) out += '⇧';
    if (has('cmdorctrl', 'commandorcontrol', 'cmd', 'command', 'meta')) out += '⌘';
    return out + keyLabel;
  }
  const out: string[] = [];
  if (has('cmdorctrl', 'commandorcontrol', 'ctrl', 'control')) out.push('Ctrl');
  if (has('alt', 'option')) out.push('Alt');
  if (has('shift')) out.push('Shift');
  if (has('cmd', 'command', 'meta')) out.push('Win');
  out.push(keyLabel);
  return out.join('+');
}
