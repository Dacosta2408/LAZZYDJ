// Correct a song's BPM and key by hand, or tap the tempo along with the music
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Play, Square } from 'lucide-react';
import { CAMELOT_MAP } from '../audio/analyzer';
import { Track } from '../types';

const KEYS = Object.values(CAMELOT_MAP).sort((a, b) => parseInt(a.camelot) - parseInt(b.camelot) || a.camelot.localeCompare(b.camelot));
const MIN_BPM = 40;
const MAX_BPM = 250;

interface TrackEditorProps {
  track: Track;
  listening: boolean;
  onListen: () => void;
  onSave: (track: Track) => void;
  onAutomatic: (track: Track) => Promise<void>;
  onClose: () => void;
}

export const TrackEditor: React.FC<TrackEditorProps> = ({ track, listening, onListen, onSave, onAutomatic, onClose }) => {
  const [bpm, setBpm] = useState(String(Math.round(track.bpm * 100) / 100));
  const [camelot, setCamelot] = useState(track.camelotKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const taps = useRef<number[]>([]);
  const [tapCount, setTapCount] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const value = Number(bpm);
  const valid = value >= MIN_BPM && value <= MAX_BPM;

  const tap = () => {
    const now = performance.now();
    // A pause of two seconds starts a new count
    if (taps.current.length && now - taps.current[taps.current.length - 1] > 2000) taps.current = [];
    taps.current = [...taps.current, now].slice(-16);
    setTapCount(taps.current.length);
    if (taps.current.length >= 4) {
      const span = taps.current[taps.current.length - 1] - taps.current[0];
      setBpm((60000 / (span / (taps.current.length - 1))).toFixed(1));
    }
  };

  const scale = (factor: number) => { if (valid) setBpm(String(Math.round(value * factor * 100) / 100)); };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const key = KEYS.find((k) => k.camelot === camelot);
    // Only what was actually changed is locked against Analyze
    const bpmChanged = Math.abs(value - track.bpm) > 0.005;
    const keyChanged = !!key && camelot !== track.camelotKey;
    onSave({
      ...track,
      bpm: bpmChanged ? value : track.bpm,
      bpmLocked: track.bpmLocked || bpmChanged,
      ...(keyChanged ? { key: key!.key, camelotKey: key!.camelot, keyLocked: true } : {}),
    });
    onClose();
  };

  const automatic = async () => {
    setBusy(true);
    setError('');
    try {
      await onAutomatic(track);
      onClose();
    } catch {
      setError('This song could not be read.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="lz-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="lz-box" role="dialog" aria-modal="true" aria-label="Edit BPM and key" onSubmit={save}>
        <h3>Edit BPM and key</h3>
        <p className="lz-song"><b>{track.title}</b> {track.artist}</p>

        <label>BPM
          <input id="te-bpm" type="number" step="0.01" min={MIN_BPM} max={MAX_BPM} value={bpm} autoFocus onChange={(e) => setBpm(e.target.value)} />
        </label>
        <div className="lz-row">
          <button type="button" className="dk-btn lz-tap" id="te-tap" onClick={tap}>TAP{tapCount ? ` (${tapCount})` : ''}</button>
          <button type="button" className="dk-btn" onClick={() => scale(0.5)}>Half</button>
          <button type="button" className="dk-btn" onClick={() => scale(2)}>Double</button>
          <button type="button" className="dk-btn" onClick={onListen}>{listening ? <><Square />Stop</> : <><Play />Listen</>}</button>
        </div>
        <p className="lz-hint">Tap at least four times in time with the music.</p>

        <label>Key
          <select id="te-key" value={camelot} onChange={(e) => setCamelot(e.target.value)}>
            {!KEYS.some((k) => k.camelot === camelot) && <option value={camelot}>{camelot || 'Unknown'}</option>}
            {KEYS.map((k) => <option key={k.camelot} value={k.camelot}>{k.camelot} ({k.key})</option>)}
          </select>
        </label>

        {!valid && <p className="lz-error">Enter a BPM from {MIN_BPM} to {MAX_BPM}.</p>}
        {error && <p className="lz-error">{error}</p>}
        <div className="lz-row lz-end">
          {(track.bpmLocked || track.keyLocked) && <button type="button" className="dk-btn" disabled={busy} onClick={automatic}>{busy ? 'Reading...' : 'Use automatic'}</button>}
          <button type="button" className="dk-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="dk-btn dk-on" disabled={!valid}>Save</button>
        </div>
      </form>
    </div>,
    document.body
  );
};
