import React from 'react';
import { useArchive } from '../../hooks/useArchive';

const sections = [
  {
    title: 'File',
    shortcuts: [
      ['New Archive', 'Ctrl/Cmd+N'],
      ['Open Archive', 'Ctrl/Cmd+O'],
      ['Close Archive', 'Ctrl/Cmd+W'],
      ['Reveal in File Manager', 'Shift+Ctrl/Cmd+R'],
      ['Preferences', 'Ctrl/Cmd+,'],
    ],
  },
  {
    title: 'Commands',
    shortcuts: [
      ['Add Files to Current Archive', 'Shift+Ctrl/Cmd+A'],
      ['Extract', 'Ctrl/Cmd+E'],
      ['Test Archive', 'Ctrl/Cmd+T'],
      ['Find Files', 'Ctrl/Cmd+F'],
      ['Archive Information', 'Shift+Ctrl/Cmd+I'],
      ['Flat View', 'Shift+Ctrl/Cmd+L'],
    ],
  },
  {
    title: 'Tools',
    shortcuts: [
      ['Hash / Checksum', 'Shift+Ctrl/Cmd+H'],
      ['Compare Archives', 'Alt+Ctrl/Cmd+D'],
      ['Batch Operations', 'Shift+Ctrl/Cmd+B'],
      ['Compression Presets', 'Shift+Ctrl/Cmd+P'],
    ],
  },
  {
    title: 'Help',
    shortcuts: [
      ['Help Guide', 'Ctrl/Cmd+?'],
      ['Keyboard Shortcuts', 'Ctrl/Cmd+/'],
    ],
  },
  {
    title: 'Navigation',
    shortcuts: [
      ['Preview Selected File', 'Space'],
    ],
  },
];

export const KeyboardShortcuts: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const close = () => setDialog('keyboardShortcuts', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Keyboard Shortcuts</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: 18, maxHeight: 520, overflowY: 'auto' }}>
          {sections.map((section) => (
            <section key={section.title}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)' }}>{section.title}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                {section.shortcuts.map(([label, keys]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12 }}>
                    <span>{label}</span>
                    <span className="help-guide-shortcut">{keys}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
};
