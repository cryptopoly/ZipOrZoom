import React, { useMemo, useState } from 'react';
import { useArchive } from '../../hooks/useArchive';

type GuideItem = {
  title: string;
  description: string;
  shortcut?: string;
};

type GuideSection = {
  icon: string;
  title: string;
  items: GuideItem[];
};

const sections: GuideSection[] = [
  {
    icon: '\uD83D\uDCE6',
    title: 'Opening & Creating',
    items: [
      { title: 'Open archive', description: 'Open a ZIP, TAR, RAR, 7Z, or other supported archive from the file picker.', shortcut: 'Ctrl/Cmd+O' },
      { title: 'Create archive', description: 'Create a new archive with format, compression, and optional password settings.', shortcut: 'Ctrl/Cmd+N' },
      { title: 'Quick compress', description: 'Drop files onto the dashboard to create a new archive instantly using your default format.' },
      { title: 'Recent archives', description: 'Reopen one of your recently opened archives directly from the dashboard.' },
    ],
  },
  {
    icon: '\u2B07',
    title: 'Extracting & Viewing',
    items: [
      { title: 'Extract files', description: 'Extract all or selected files to a destination folder.', shortcut: 'Ctrl/Cmd+E' },
      { title: 'Test archive', description: 'Run an integrity check against the current archive.', shortcut: 'Ctrl/Cmd+T' },
      { title: 'View file', description: 'Open a selected file from inside the archive in its default app.' },
      { title: 'Quick preview', description: 'Press Space to preview the selected file without fully extracting the whole archive.', shortcut: 'Space' },
      { title: 'Drag files out', description: 'Drag selected archive items straight to Finder, Explorer, or your Linux desktop to extract on drop.' },
    ],
  },
  {
    icon: '\uD83D\uDD0D',
    title: 'Browsing & Analysis',
    items: [
      { title: 'Search', description: 'Use the address-bar search field to filter the current archive contents.', shortcut: 'Ctrl/Cmd+F' },
      { title: 'Flat view', description: 'Switch between folder browsing and a flat archive-wide file list.', shortcut: 'Shift+Ctrl/Cmd+L' },
      { title: 'Archive info', description: 'Open archive metadata, comments, and archive-specific actions from the menu or toolbar.', shortcut: 'Shift+Ctrl/Cmd+I' },
      { title: 'Benchmark', description: 'Compare compression ratio and throughput across ZIP, TAR.GZ, TAR.BZ2, and TAR.XZ using your own machine.' },
      { title: 'Hash / checksum', description: 'Generate hashes for files using the Tools actions.' },
      { title: 'Archive diff', description: 'Compare two archives and inspect added, removed, or changed items.' },
      { title: 'Batch operations', description: 'Run common archive actions across multiple files at once.' },
    ],
  },
  {
    icon: '\u2699',
    title: 'Automation & Maintenance',
    items: [
      { title: 'Watch folders', description: 'Monitor folders and auto-compress their contents into archives.' },
      { title: 'Health dashboard', description: 'Track recent archives and run integrity checks from one place.' },
      { title: 'Reveal archive', description: 'Show the current archive in Finder, Explorer, or your Linux file manager.' },
      { title: 'Open in terminal', description: 'Open a terminal in the archive folder for command-line work.' },
      { title: 'Preferences', description: 'Set default formats, compression levels, extraction behavior, and update settings.' },
      { title: 'Keyboard shortcuts', description: 'Open the shortcut reference from the Help menu anytime.', shortcut: 'Ctrl/Cmd+/' },
    ],
  },
];

export const HelpGuide: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const [searchText, setSearchText] = useState('');

  const filteredSections = useMemo(() => {
    if (!searchText.trim()) return sections;

    const query = searchText.toLowerCase();
    return sections.flatMap((section) => {
      if (section.title.toLowerCase().includes(query)) {
        return [section];
      }

      const items = section.items.filter((item) =>
        item.title.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query) ||
        item.shortcut?.toLowerCase().includes(query)
      );

      return items.length > 0 ? [{ ...section, items }] : [];
    });
  }, [searchText]);

  const close = () => setDialog('helpGuide', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog dialog-wide help-guide-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>How to use ZipOrZoom</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body help-guide-body">
          <div className="help-guide-intro">
            <h2>Cross-platform archive manager</h2>
            <p>Compress, extract, browse, compare, and automate archive workflows from one window.</p>
          </div>

          <div className="help-guide-search">
            <input
              type="text"
              className="form-input"
              placeholder="Search features, shortcuts, tools..."
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </div>

          <div className="help-guide-highlights">
            <div className="help-guide-card">
              <span className="help-guide-card-label is-green">START HERE</span>
              <p>Open an archive, create a new one, or drop files onto the dashboard to compress them immediately.</p>
            </div>
            <div className="help-guide-card">
              <span className="help-guide-card-label is-orange">GOOD TO KNOW</span>
              <p>The Electron app is the one packaged for Windows and Linux, so this is the cross-platform surface to improve.</p>
            </div>
          </div>

          {filteredSections.map((section) => (
            <section key={section.title} className="help-guide-section">
              <div className="help-guide-section-title">
                <span>{section.icon}</span>
                <span>{section.title}</span>
              </div>
              <div className="help-guide-items">
                {section.items.map((item) => (
                  <div key={item.title} className="help-guide-item">
                    <div className="help-guide-item-title">{item.title}</div>
                    <div className="help-guide-item-body">
                      <p>{item.description}</p>
                      {item.shortcut && <span className="help-guide-shortcut">{item.shortcut}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}

          {filteredSections.length === 0 && (
            <div className="help-guide-empty">No results for “{searchText}”.</div>
          )}
        </div>
      </div>
    </div>
  );
};
