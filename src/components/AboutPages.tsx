// The Updates and About pages of the Settings window
import React, { useState } from 'react';
import { OPEN_QUICK_START } from './QuickStart';
import licenseText from '../../LICENSE?raw';
import { APP_VERSION, REPO_URL, WHATS_NEW } from '../version';

interface Bridge {
  openExternal?: (u: string) => void;
  checkUpdate?: () => Promise<{ state: 'dev' | 'latest' | 'available' | 'none' | 'error'; version?: string }>;
  downloadUpdate?: () => Promise<{ ok: boolean }>;
  installUpdate?: () => void;
  onUpdateProgress?: (listener: (percent: number) => void) => () => void;
}
const desktop = () => (window as unknown as { lazydj?: Bridge }).lazydj;

const openLink = (url: string) => {
  const bridge = desktop();
  if (bridge?.openExternal) bridge.openExternal(url);
  else window.open(url, '_blank', 'noopener');
};

/** True when version a is higher than version b */
const newer = (a: string, b: string) => {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
};

export const UpdatesPage: React.FC = () => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [download, setDownload] = useState('');
  // Installed copies update themselves: download, then restart
  const [step, setStep] = useState<'idle' | 'found' | 'ready'>('idle');

  const check = async () => {
    setBusy(true);
    setMessage('Checking...');
    setDownload('');
    setStep('idle');
    try {
      const installed = await desktop()?.checkUpdate?.();
      if (installed && installed.state !== 'dev') {
        if (installed.state === 'available') setStep('found');
        setMessage({
          available: `Version ${installed.version} is available.`,
          latest: 'You have the latest version.',
          none: 'No public release has been published yet.',
          error: 'Could not check. Make sure this computer is online and try again.',
        }[installed.state]);
        return;
      }
      const answer = await fetch(`${REPO_URL.replace('github.com', 'api.github.com/repos')}/releases/latest`, { cache: 'no-store' });
      if (answer.status === 404) {
        setMessage('No public release has been published yet.');
        return;
      }
      if (!answer.ok) throw new Error(String(answer.status));
      const release = await answer.json();
      const latest = String(release.tag_name || '').replace(/^v/i, '');
      if (latest && newer(latest, APP_VERSION)) {
        setMessage(`Version ${latest} is available.`);
        setDownload(`${REPO_URL}/releases/latest`);
      } else {
        setMessage('You have the latest version.');
      }
    } catch {
      setMessage('Could not check. Make sure this computer is online and try again.');
    } finally {
      setBusy(false);
    }
  };

  const fetchUpdate = async () => {
    setBusy(true);
    setMessage('Downloading...');
    const stop = desktop()?.onUpdateProgress?.((percent) => setMessage(`Downloading... ${Math.round(percent)}%`));
    const result = await desktop()?.downloadUpdate?.();
    stop?.();
    setStep(result?.ok ? 'ready' : 'found');
    setMessage(result?.ok ? 'Downloaded. It installs when you restart LAZZYDJ.' : 'The download did not finish. Try again.');
    setBusy(false);
  };

  return (
    <>
      <section className="st-card">
        <h3>Check for updates</h3>
        <p>You are using LAZZYDJ version <b>{APP_VERSION}</b>.</p>
        <div className="st-choices">
          <button id="btn-check-updates" type="button" className="dk-btn dk-on" disabled={busy} onClick={check}>Check for updates</button>
          {download && <button type="button" className="dk-btn" onClick={() => openLink(download)}>Open download page</button>}
          {step === 'found' && <button id="btn-download-update" type="button" className="dk-btn dk-on" disabled={busy} onClick={fetchUpdate}>Download update</button>}
          {step === 'ready' && <button id="btn-install-update" type="button" className="dk-btn dk-on" onClick={() => desktop()?.installUpdate?.()}>Restart and install (stops the music)</button>}
        </div>
        <p role="status">{message}</p>
      </section>
      <section className="st-card">
        <h3>New in {APP_VERSION}</h3>
        <ul>{WHATS_NEW.map((line) => <li key={line}>{line}</li>)}</ul>
      </section>
    </>
  );
};

const CREDITS: Array<[string, string]> = [
  ['SCNet stem model by starrytong', 'MIT'],
  ['SCNet ONNX export by ossia-music', 'MIT'],
  ['Demucs by Meta, demucs-web', 'MIT'],
  ['ONNX Runtime by Microsoft', 'MIT'],
  ['Signalsmith Stretch (key lock)', 'MIT'],
  ['React, Motion', 'MIT'],
  ['Lucide icons', 'ISC'],
  ['Electron, Vite, Tailwind CSS', 'MIT'],
  ['Plus Jakarta Sans, JetBrains Mono fonts', 'OFL'],
];

const REQUIREMENTS: Array<[string, string, string]> = [
  ['Windows', 'Windows 10 or 11, 64-bit', 'Windows 11'],
  ['Processor', '4-core Intel or AMD', '6 cores or more'],
  ['Memory (RAM)', '8 GB', '16 GB'],
  ['Free disk space', '2 GB, plus room for a copy of your music', 'SSD'],
  ['Screen', '1366 x 768', '1920 x 1080'],
  ['Graphics', 'No graphics card needed', 'DirectX 12 card for faster stems'],
];

const showQuickStart = () => window.dispatchEvent(new Event(OPEN_QUICK_START));

export const AboutPage: React.FC = () => (
  <>
    <section className="st-card st-hero">
      <img src="./icon.png" alt="" />
      <div>
        <strong>LAZZYDJ</strong>
        <span>Version {APP_VERSION}</span>
        <p>Your own music, mixed for you. LAZZYDJ is an auto DJ for Windows that works with or without a controller.</p>
        <button id="btn-quick-start" type="button" className="dk-btn" style={{ padding: '4px 12px' }} onClick={showQuickStart}>Show quick start</button>
      </div>
    </section>
    <section className="st-card">
      <h3>Created by</h3>
      <div className="st-creator"><b>David Acosta</b><span>Creator, Founder and Chief Groove Architect</span></div>
      <div className="st-creator"><b>Audio Waxx Productionz</b><span>AI Co-Pilot and Resident Beatmatch Engineer</span></div>
    </section>
    <section className="st-card">
      <h3>What it does</h3>
      <ul>
        <li>Auto Mix builds a set from your songs, matching tempo, bars and keys</li>
        <li>Two or four decks with sync, key lock, hot cues, loops and effects</li>
        <li>Splits songs into vocals, drums, bass and melody on your computer</li>
        <li>Library with crates, smart crates, BPM and key analysis, and backups</li>
        <li>Recording and MIDI controller support</li>
      </ul>
    </section>
    <section className="st-card">
      <h3>PC requirements</h3>
      {REQUIREMENTS.map(([part, min, best]) => <div className="st-row" key={part}><span>{part}</span><span>{min} (best: {best})</span></div>)}
      <p>Stems use about 2.3 GB of memory while they work, and took about 2.5 minutes for a 4-minute song on an Intel i7-8700 processor. The minimums are estimates. A MIDI controller is optional, and internet is not needed to mix.</p>
    </section>
    <section className="st-card">
      <h3>Credits</h3>
      {CREDITS.map(([name, license]) => <div className="st-row" key={name}><span>{name}</span><span>{license}</span></div>)}
    </section>
    <section className="st-card">
      <h3>MIT License</h3>
      <pre className="st-license">{licenseText.split(/\r?\n\r?\n/).map((p) => p.replace(/\r?\n/g, ' ')).join('\n\n')}</pre>
    </section>
  </>
);
