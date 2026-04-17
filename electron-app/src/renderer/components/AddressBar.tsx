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
      >
        {'\u25C0'}
      </button>
      <button
        className="nav-btn"
        onClick={goForward}
        disabled={pathForwardStack.length === 0}
        title="Forward"
      >
        {'\u25B6'}
      </button>
      <button
        className="nav-btn"
        onClick={goUp}
        disabled={currentPath === ''}
        title="Up"
      >
        {'\u25B2'}
      </button>

      <div className="breadcrumbs">
        {breadcrumbs.map((crumb, idx) => (
          <React.Fragment key={crumb.path + idx}>
            {idx > 0 && <span className="breadcrumb-sep">/</span>}
            <span
              className={`breadcrumb-item ${idx === breadcrumbs.length - 1 ? 'current' : ''}`}
              onClick={() => {
                if (idx < breadcrumbs.length - 1) {
                  navigateToPath(crumb.path);
                }
              }}
            >
              {crumb.label}
            </span>
          </React.Fragment>
        ))}
      </div>

      <div className={`address-search ${isSearchFocused ? 'is-focused' : ''}`}>
        <span className="address-search-icon">{'\uD83D\uDD0D'}</span>
        <input
          ref={searchInputRef}
          type="text"
          placeholder={isFlatView ? 'Find across archive files...' : 'Find in archive...'}
          value={searchQuery}
          onFocus={() => setIsSearchFocused(true)}
          onBlur={() => setIsSearchFocused(false)}
          onChange={(e) => setSearch(e.target.value)}
        />
        {searchQuery && (
          <button
            className="address-search-clear"
            onClick={() => {
              setSearch('');
              searchInputRef.current?.focus();
            }}
            title="Clear search"
          >
            {'\u2715'}
          </button>
        )}
      </div>
    </div>
  );
};
