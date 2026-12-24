// Stem buttons on a deck: prepare once, then turn each part of the song on or off
import React from 'react';
import { audioEngine } from '../audio/audioEngine';
import { Track } from '../types';
import { cancelStems, prepareStems, StemName, toggleStem, useStems } from '../utils/stems';

const BUTTONS: { name: StemName; label: string; color: string }[] = [
  { name: 'vocals', label: 'VOCAL', color: '#f472b6' },
  { name: 'drums', label: 'DRUMS', color: '#fbbf24' },
  { name: 'bass', label: 'BASS', color: '#60a5fa' },
  { name: 'other', label: 'MELODY', color: '#4ade80' },
];

export function StemRow({ deck, track }: { deck: 'A' | 'B' | 'C' | 'D'; track: Track | null }) {
  const { saved, queue, stage, progress, error } = useStems();
  const id = track?.id ?? '';
  const place = queue.indexOf(id);
  const row = `deck-${deck.toLowerCase()}-stems`;

  if (track && saved[id]) {
    const on = audioEngine.getStemsOn(deck, id);
    const order = ['drums', 'bass', 'other', 'vocals'];
    return (
      <div id={row} className="dk-stems" role="group" aria-label="Stems">
        {BUTTONS.map((b) => {
          const live = on[order.indexOf(b.name)];
          return (
            <button key={b.name} type="button" data-stem={b.name} className={`dk-btn ${live ? 'is-live' : 'is-cut'}`} style={{ '--stem': b.color } as React.CSSProperties} aria-pressed={live} title={live ? `Mute ${b.label.toLowerCase()}` : `Bring ${b.label.toLowerCase()} back`} onClick={() => toggleStem(deck, id, b.name).catch((err) => console.error('Could not use the stems:', err))}>{b.label}</button>
          );
        })}
      </div>
    );
  }

  const text = place > 0 ? `STEMS WAITING (${place})`
    : place === 0 ? (stage === 'download' ? `DOWNLOADING ${Math.round(progress * 100)}%` : stage === 'start' ? 'STARTING STEMS' : `PREPARING STEMS ${Math.round(progress * 100)}%`)
    : error?.id === id && id ? 'STEMS FAILED. TRY AGAIN' : 'GET STEMS';

  return (
    <div id={row} className="dk-stems">
      <button type="button" className="dk-btn dk-stems-get" disabled={!track} onClick={() => (place >= 0 ? window.confirm('Stop preparing stems?') && cancelStems() : prepareStems([track!]))} title={error?.id === id && id ? error.message : place >= 0 ? 'Click to stop' : 'Split this song into vocals, drums, bass and melody'}>
        {place === 0 && <i style={{ width: `${Math.round(progress * 100)}%` }} />}
        <span>{text}</span>
      </button>
    </div>
  );
}
