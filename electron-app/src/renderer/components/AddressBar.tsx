import React, { useEffect, useRef, useState } from 'react';
import { useArchive } from '../hooks/useArchive';

export const AddressBar: React.FC = () => {
  const archiveURL = useArchive((s) => s.archiveURL);
  const currentPath = useArchive((s) => s.currentPath);
  const pathHistory = useArchive((s) => s.pathHistory);
  const pathForwardStack = useArchive((s) => s.pathForwardStack);
  const goBack = useArchive((s) => s.goBack);
  const goForward = useArchive((s) => s.goForward);
  const goUp = useArchive((s) => s.goUp);
  const navigateToPath = useArchive((s) => s.navigateToPath);
  const searchQuery = useArchive((s) => s.searchQuery);
  const searchFocusNonce = useArchive((s) => s.searchFocusNonce);
  const setSearch = useArchive((s) => s.setSearch);
  const isFlatView = useArchive((s) => s.isFlatView);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const didMountRef = useRef(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  // Typing updates the box at once; the list filters 150 ms after the last key.
  const [draft, setDraft] = useState(searchQuery);
  const debounceRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    setDraft(searchQuery);
  }, [searchQuery]);

  useEffect(() => () => window.clearTimeout(debounceRef.current), []);

  const updateSearch = (value: string, immediate = false) => {
    setDraft(value);
    window.clearTimeout(debounceRef.current);
    if (immediate) {
      setSearch(value);
    } else {
      debounceRef.current = window.setTimeout(() => setSearch(value), 150);
    }
  };

  const archiveName = archiveURL ? archiveURL.split('/').pop() || archiveURL : '';
  const pathParts = currentPath ? currentPath.split('/').filter(Boolean) : [];

  const breadcrumbs: { label: string; path: string }[] = [
    { label: archiveName, path: '' },
  ];

  let accumulated = '';
  for (const part of pathParts) {
    accumulated = accumulated ? `${accumulated}/${part}` : part;
    breadcrumbs.push({ label: part, path: accumulated });
  }

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }

    if (!archiveURL) return;
    const input = searchInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [searchFocusNonce]);

  return (
    <div className="address-bar">
      <button
        className="nav-btn"
        onClick={goBack}
        disabled={pathHistory.length === 0}
        title="Back"
        aria-label="Back"
      >
        <span aria-hidden="true">{'\u25C0'}</span>
      </button>
      <button
        className="nav-btn"
        onClick={goForward}
        disabled={pathForwardStack.length === 0}
        title="Forward"
        aria-label="Forward"
      >
        <span aria-hidden="true">{'\u25B6'}</span>
      </button>
      <button
        className="nav-btn"
        onClick={goUp}
        disabled={currentPath === ''}
        title="Enclosing folder"
        aria-label="Enclosing folder"
      >
        <span aria-hidden="true">{'\u25B2'}</span>
      </button>

      <nav className="breadcrumbs" aria-label="Folder path">
        <ol className="breadcrumb-list">
          {breadcrumbs.map((crumb, idx) => {
            const isCurrent = idx === breadcrumbs.length - 1;
            return (
              <li key={crumb.path + idx} className="breadcrumb-entry">
                {idx > 0 && <span className="breadcrumb-sep" aria-hidden="true">/</span>}
                <button
                  type="button"
                  className={`breadcrumb-item ${isCurrent ? 'current' : ''}`}
                  aria-current={isCurrent ? 'location' : undefined}
                  onClick={() => {
                    if (!isCurrent) navigateToPath(crumb.path);
                  }}
                >
                  {crumb.label}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className={`address-search ${isSearchFocused ? 'is-focused' : ''}`}>
        <span className="address-search-icon" aria-hidden="true">{'\uD83D\uDD0D'}</span>
        <input
          ref={searchInputRef}
          type="search"
          aria-label={isFlatView ? 'Find across archive files' : 'Find in this folder'}
          placeholder={isFlatView ? 'Find across archive files...' : 'Find in archive...'}
          value={draft}
          onFocus={() => setIsSearchFocused(true)}
          onBlur={() => setIsSearchFocused(false)}
          onChange={(e) => updateSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') updateSearch(draft, true);
            if (e.key === 'Escape' && draft) {
              e.preventDefault();
              updateSearch('', true);
            }
          }}
        />
        {draft && (
          <button
            className="address-search-clear"
            onClick={() => {
              updateSearch('', true);
              searchInputRef.current?.focus();
            }}
            title="Clear search"
            aria-label="Clear search"
          >
            <span aria-hidden="true">{'\u2715'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
