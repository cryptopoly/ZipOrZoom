import React, { useMemo, useState } from 'react';
import { useArchive } from '../../hooks/useArchive';
import { Dialog } from '../Dialog';
import { usePlatform } from '../../hooks/usePlatform';
import { formatShortcut } from '../../utils/format';
import { ACCELERATORS } from '../../utils/shortcuts';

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
    icon: '\u2302',
    title: 'Dashboard & Getting Started',
    items: [
      { title: 'Open archive', description: 'Open a ZIP, TAR, GZ, BZ2, XZ, ZSTD, Brotli, LZ4, RAR, 7Z, or other supported archive from the file picker.', shortcut: ACCELERATORS.openArchive },
      { title: 'Create archive', description: 'Open the Create Archive dialog to build a new archive from files or folders.', shortcut: ACCELERATORS.newArchive },
      { title: 'Smart dashboard drop', description: 'Drop files or folders onto the dashboard to compress them immediately. Drop existing archives onto the dashboard to extract them immediately.' },
      { title: 'Home button', description: 'Use the toolbar Home button to close the current archive and return to the dashboard.' },
      { title: 'Recent archives', description: 'Reopen recently used archives from the dashboard or the Recent Archives dialog.' },
      { title: 'Close archive', description: 'Close the current archive and return to the dashboard.', shortcut: ACCELERATORS.closeArchive },
    ],
  },
  {
    icon: '+',
    title: 'Creating & Updating Archives',
    items: [
      { title: 'Format and level', description: 'Choose the output format and compression level for new archives. Tool-backed formats appear when their support tools are installed.' },
      { title: 'Passwords and encryption', description: 'Create encrypted ZIP, RAR, and 7Z archives with password confirmation.' },
      { title: 'Split volumes', description: 'Split a new archive into multiple parts using KB, MB, or GB sizes.' },
      { title: 'Self-extracting archives', description: 'Create ZIP-based self-extracting archives for the current platform family when supported.' },
      { title: 'Update modes', description: 'Add, Update, Freshen, or Synchronize an existing archive instead of always creating a fresh one.' },
      { title: 'Solid archive mode', description: 'Enable solid archive mode for RAR and 7Z when you want better compression on similar files.' },
      { title: 'Recovery record', description: 'Add a recovery record to RAR archives for better resilience.' },
      { title: 'Lock archive', description: 'Lock a RAR archive after creation so it cannot be modified again.' },
      { title: 'Archive comment', description: 'Write comments into ZIP and RAR archives.' },
      { title: '7Z tuning', description: 'Adjust 7Z method, dictionary size, word size, and thread count.' },
      { title: 'Estimate size', description: 'Estimate compressed size before creating an archive.' },
      { title: 'Duplicate scan', description: 'Detect duplicate source files before creating an archive.' },
      { title: 'Presets in create flow', description: 'Use saved presets to prefill format and advanced creation settings.' },
    ],
  },
  {
    icon: '\u2B07',
    title: 'Extracting, Viewing & Opening Files',
    items: [
      { title: 'Extract all or selected', description: 'Extract the whole archive or only the items you selected in the file list.', shortcut: ACCELERATORS.extract },
      { title: 'Extract preferences', description: 'Extraction honors settings such as extract-to-subfolder, overwrite handling, open-after-extract, and delete-after-extract.' },
      { title: 'View file', description: 'Open a selected archive item in its default app by extracting it to a temporary location.' },
      { title: 'Quick preview', description: 'Press Space to preview the selected file without manually extracting the whole archive first.', shortcut: 'Space' },
      { title: 'Drag files out', description: 'Drag selected archive items directly into Finder, Explorer, or your Linux desktop to extract on drop.' },
      { title: 'Password prompt', description: 'If an archive is encrypted, ZipOrZoom prompts for the password when opening or extracting it.' },
    ],
  },
  {
    icon: '\uD83D\uDD0D',
    title: 'Browsing & Navigation',
    items: [
      { title: 'Search', description: 'Use the address-bar search field to filter the current archive contents.', shortcut: ACCELERATORS.find },
      { title: 'Flat view', description: 'Switch between folder browsing and a flat archive-wide file list.', shortcut: ACCELERATORS.flatView },
      { title: 'Breadcrumbs', description: 'Navigate inside the archive using the breadcrumb path bar.' },
      { title: 'Back, Forward, and Up', description: 'Use the navigation buttons to move around the archive hierarchy.' },
      { title: 'Archive info', description: 'Open archive metadata and archive-specific actions from the menu or toolbar.', shortcut: ACCELERATORS.archiveInfo },
      { title: 'Show hidden files', description: 'Toggle hidden file visibility from Preferences when you need to inspect dotfiles or metadata.' },
    ],
  },
  {
    icon: '\u2692',
    title: 'Testing, Comparison & Repair',
    items: [
      { title: 'Test archive', description: 'Run an integrity check against the current archive.', shortcut: ACCELERATORS.testArchive },
      { title: 'Repair ZIP archives', description: 'Attempt to repair a damaged ZIP archive and produce a repaired copy.' },
      { title: 'Hash / checksum', description: 'Generate hashes for files from the Tools actions.' },
      { title: 'Archive diff', description: 'Compare two archives and inspect added, removed, or changed items.' },
      { title: 'Archive timeline', description: 'Review archive history and compare related archive versions.' },
      { title: 'Benchmark', description: 'Compare compression ratio and throughput across supported benchmark formats using your own machine.' },
    ],
  },
  {
    icon: '\u21BB',
    title: 'Archive Maintenance & Utilities',
    items: [
      { title: 'Add files to an archive', description: 'Add more files to the current archive from the Commands menu or create flow.', shortcut: ACCELERATORS.addFiles },
      { title: 'Delete from ZIP', description: 'Delete selected files or folders from ZIP archives.' },
      { title: 'Split existing archives', description: 'Split an existing archive into part files after it has already been created.' },
      { title: 'Recompress and convert', description: 'Convert an archive to another format with the Rezip / Recompress tools.' },
      { title: 'Archive comment', description: 'View or edit comments stored inside ZIP and RAR archives.' },
      { title: 'Lock current archive', description: 'Lock a RAR archive after creation so it cannot be modified again.' },
      { title: 'Reveal archive', description: 'Show the current archive in Finder, Explorer, or your Linux file manager.' },
      { title: 'Open in terminal', description: 'Open a terminal in the archive folder for command-line work.' },
    ],
  },
  {
    icon: '\u2699',
    title: 'Automation, Monitoring & Preferences',
    items: [
      { title: 'Batch operations', description: 'Run common archive actions across multiple files at once.' },
      { title: 'Watch folders', description: 'Monitor folders and auto-compress their contents into archives.' },
      { title: 'Compression presets', description: 'Save and reuse compression presets.' },
      { title: 'Health dashboard', description: 'Track archives and run integrity checks from one place.' },
      { title: 'Preferences', description: 'Set default formats, compression levels, extraction behavior, theme, optional tools, and update settings.' },
      { title: 'Default archive app', description: 'On the packaged macOS Electron build, Preferences can register ZipOrZoom as the default handler for supported archive types.' },
      { title: 'Install optional format tools', description: 'Install 7Z, RAR, ZSTD, Brotli, and LZ4 support tools from Preferences when they are missing.' },
    ],
  },
  {
    icon: '\u24D8',
    title: 'Help, Updates & Reference',
    items: [
      { title: 'Keyboard shortcuts', description: 'Open the shortcut reference from the Help menu anytime.', shortcut: ACCELERATORS.keyboardShortcuts },
      { title: 'Help guide', description: 'Open this in-app guide from the Help menu.', shortcut: ACCELERATORS.helpGuide },
      { title: 'About panel', description: 'Review app identity and version information.' },
      { title: 'Update checks', description: 'Check for app updates from the Help menu and install downloaded updates from the update dialog.' },
    ],
  },
];

export const HelpGuide: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);
  const { isMac } = usePlatform();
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
        (item.shortcut ? formatShortcut(item.shortcut, isMac).toLowerCase().includes(query) : false)
      );

      return items.length > 0 ? [{ ...section, items }] : [];
    });
  }, [searchText, isMac]);

  const close = () => setDialog('helpGuide', false);

  return (
    <Dialog title="How to use ZipOrZoom" onClose={close} className="dialog-wide help-guide-dialog">
      <div className="dialog-body help-guide-body">
        <div className="help-guide-intro">
          <h2>Cross-platform archive manager</h2>
          <p>Compress, extract, inspect, compare, repair, and automate archive workflows from one window.</p>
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
            <p>Open an archive, create a new one, or use the smart dashboard drop zone to compress files and folders or extract existing archives immediately.</p>
          </div>
          <div className="help-guide-card">
            <span className="help-guide-card-label is-orange">GOOD TO KNOW</span>
            <p>Most actions are available from both the toolbar and the menu bar, and the packaged macOS Electron build can also register ZipOrZoom as the default archive app.</p>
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
                    {item.shortcut && <kbd className="help-guide-shortcut">{formatShortcut(item.shortcut, isMac)}</kbd>}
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
    </Dialog>
  );
};
