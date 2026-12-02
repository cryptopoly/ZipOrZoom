import React from 'react';
import { useArchive } from '../hooks/useArchive';
import { useResolvedTheme } from '../utils/theme';

interface ThemeToggleProps {
  className?: string;
  style?: React.CSSProperties;
}

/** Quick switch to the opposite of what is on screen. Preferences has System/Light/Dark. */
export const ThemeToggle: React.FC<ThemeToggleProps> = ({ className, style }) => {
  const theme = useArchive((s) => s.theme);
  const setTheme = useArchive((s) => s.setTheme);
  const resolved = useResolvedTheme(theme);

  const isDark = resolved === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const glyph = isDark ? '☀️' : '\u{1F319}';

  return (
    <button
      type="button"
      className={`theme-toggle${className ? ` ${className}` : ''}`}
      style={style}
      onClick={() => void setTheme(isDark ? 'light' : 'dark')}
      aria-label={label}
      title={label}
    >
      <span className="theme-toggle-glyph" aria-hidden="true">{glyph}</span>
    </button>
  );
};
