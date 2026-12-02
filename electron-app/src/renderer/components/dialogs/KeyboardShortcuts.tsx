import React from 'react';
import { useArchive } from '../../hooks/useArchive';
import { usePlatform } from '../../hooks/usePlatform';
import { formatShortcut } from '../../utils/format';
import { ACCELERATORS, listShortcuts, type ShortcutName } from '../../utils/shortcuts';
import { Dialog } from '../Dialog';

const menuSections: { title: string; shortcuts: [string, ShortcutName][] }[] = [
  {
    title: 'File',
    shortcuts: [
      ['New Archive', 'newArchive'],
      ['Open Archive', 'openArchive'],
      ['Close Archive', 'closeArchive'],
      ['Reveal in File Manager', 'revealArchive'],
      ['Preferences', 'preferences'],
    ],
  },
  {
    title: 'Commands',
    shortcuts: [
      ['Add Files to Current Archive', 'addFiles'],
      ['Extract', 'extract'],
      ['Test Archive', 'testArchive'],
      ['Find Files', 'find'],
      ['Archive Information', 'archiveInfo'],
      ['Flat View', 'flatView'],
    ],
  },
  {
    title: 'Help',
    shortcuts: [
      ['Help Guide', 'helpGuide'],
      ['Keyboard Shortcuts', 'keyboardShortcuts'],
    ],
  },
];

export const KeyboardShortcuts: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const { isMac } = usePlatform();

  const close = () => setDialog('keyboardShortcuts', false);

  const sections: { title: string; rows: [string, string][] }[] = [
    ...menuSections.map((section) => ({
      title: section.title,
      rows: section.shortcuts.map(([label, name]) => [label, formatShortcut(ACCELERATORS[name], isMac)] as [string, string]),
    })),
    { title: 'File List', rows: listShortcuts(isMac) },
  ];

  return (
    <Dialog title="Keyboard Shortcuts" onClose={close} className="dialog-wide">
      <div className="dialog-body" style={{ display: 'flex', flexDirection: 'column', gap: 18, maxHeight: 520, overflowY: 'auto' }}>
        {sections.map((section) => (
          <section key={section.title} aria-labelledby={`shortcuts-${section.title}`}>
            <h3 id={`shortcuts-${section.title}`} style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)', margin: 0 }}>{section.title}</h3>
            <dl style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
              {section.rows.map(([label, keys]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12 }}>
                  <dt>{label}</dt>
                  <dd style={{ margin: 0 }}><kbd className="help-guide-shortcut">{keys}</kbd></dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
};
