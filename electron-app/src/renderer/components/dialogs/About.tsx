import React, { useState, useEffect } from 'react';
import { useArchive } from '../../hooks/useArchive';
import appIcon from '../../assets/ziporzoom-mark.svg';

export const About: React.FC = () => {
  const setDialog = useArchive((s) => s.setDialog);

  const [version, setVersion] = useState('');
  const [platform, setPlatform] = useState('');

  useEffect(() => {
    window.api.getAppVersion().then(setVersion).catch(() => setVersion('0.1'));
    window.api.getPlatform().then(setPlatform).catch(() => setPlatform(navigator.platform));
  }, []);

  const close = () => setDialog('about', false);

  return (
    <div className="dialog-overlay" onClick={close}>
      <div className="dialog" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header">
          <span>About</span>
          <button className="close-btn" onClick={close}>{'\u2715'}</button>
        </div>

        <div className="dialog-body" style={{ textAlign: 'center', padding: '24px 20px' }}>
          <img src={appIcon} alt="ZipOrZoom icon" className="about-app-icon" />
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>
            ZipOrZoom
          </div>
          <div className="text-muted" style={{ fontSize: 12, marginBottom: 16 }}>
            Version {version || '0.1'}
          </div>

          <div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--text-secondary)' }}>
            A cross-platform archive manager supporting ZIP, TAR, 7Z, RAR,
            Zstandard, Brotli, LZ4, and more.
          </div>

          <div style={{
            marginTop: 16,
            padding: '8px 12px',
            background: 'var(--bg-tertiary)',
            borderRadius: 'var(--radius-sm)',
            fontSize: 11,
            color: 'var(--text-muted)',
          }}>
            <div>Platform: {platform}</div>
            <div>Electron + React + TypeScript</div>
          </div>

          <div className="text-muted" style={{ fontSize: 11, marginTop: 12, lineHeight: 1.5 }}>
            Includes 7-Zip, Copyright (C) 1999-2026 Igor Pavlov, under the GNU LGPL
            (with unRAR restriction) and BSD licenses. See 7zip/License.txt and
            THIRD_PARTY_NOTICES.txt in the app resources.
          </div>
        </div>

        <div className="dialog-footer" style={{ justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={close}>OK</button>
        </div>
      </div>
    </div>
  );
};
