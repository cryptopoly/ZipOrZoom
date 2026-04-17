import React from 'react';
import { useArchive } from '../hooks/useArchive';

interface ThemeToggleProps {
  className?: string;
  style?: React.CSSProperties;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ className, style }) => {
  const theme = useArchive((s) => s.theme);
  const setTheme = useArchive((s) => s.setTheme);

  const isDark = theme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const glyph = isDark ? '\u2600\uFE0F' : '\u{1F319}';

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
