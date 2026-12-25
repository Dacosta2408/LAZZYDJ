import React, { useEffect, useState } from 'react';

const SEEN = 'lazzydj.quickStartSeen';
export const OPEN_QUICK_START = 'lazzydj:quickstart';

/** Shown the first time the app opens; Settings, About can bring it back */
export const QuickStart: React.FC = () => {
  const [open, setOpen] = useState(() => !localStorage.getItem(SEEN));
  const close = () => { localStorage.setItem(SEEN, '1'); setOpen(false); };

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_QUICK_START, show);
    return () => window.removeEventListener(OPEN_QUICK_START, show);
  }, []);

  if (!open) return null;
  return (
    <div className="lz-modal" style={{ zIndex: 400 }}>
      <div id="quick-start" className="lz-box lz-wide" role="dialog" aria-modal="true" aria-label="Quick start">
        <h3>Welcome to LAZZYDJ</h3>
        <ol className="lz-steps">
          <li><b>Add your music.</b> Press <b>+ Files</b> in the library, or drag a folder onto the window.</li>
          <li><b>Check the BPM.</b> If a song has none, press <b>Analyze</b>.</li>
          <li><b>Press AUTOMIX</b> at the top. With two or more songs ready, it builds the set and mixes it for you.</li>
        </ol>
        <p>Press F1 at any time to see the keyboard shortcuts.</p>
        <button id="btn-quick-start-close" type="button" className="dk-btn dk-on" autoFocus onClick={close}>Got it</button>
      </div>
    </div>
  );
};
