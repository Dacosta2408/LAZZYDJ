// Stem buttons on a deck: prepare once, then turn each part of the song on or off
import React from 'react';
import { audioEngine } from '../audio/audioEngine';
import { Track } from '../types';
import { cancelStems, prepareStems, stemAction, StemName, useStems } from '../utils/stems';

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

  const press = (action: Parameters<typeof stemAction>[1]) => stemAction(deck, action).catch((err) => console.error('Could not use the stems:', err));

  if (track && saved[id]) {
    const on = audioEngine.getStemsOn(deck, id);
    const order = ['drums', 'bass', 'other', 'vocals'];
    return (
      <div id={row} className="dk-stems is-ready" role="group" aria-label="Stems">
        {BUTTONS.map((b) => {
          const live = on[order.indexOf(b.name)];
          return (
            <button key={b.name} type="button" data-stem={b.name} className={`dk-btn ${live ? 'is-live' : 'is-cut'}`} style={{ '--stem': b.color } as React.CSSProperties} aria-pressed={live} title={live ? `Mute ${b.label.toLowerCase()}` : `Bring ${b.label.toLowerCase()} back`} onClick={() => press(b.name)}>{b.label}</button>
          );
        })}
        <button type="button" data-preset="acapella" className={`dk-btn ${on[3] && !on[0] && !on[1] && !on[2] ? 'dk-on' : ''}`} aria-pressed={on[3] && !on[0] && !on[1] && !on[2]} title="Vocals only. Press again for the whole song" onClick={() => press('acapella')}>ACAPELLA</button>
        <button type="button" data-preset="instrumental" className={`dk-btn ${!on[3] && on[0] && on[1] && on[2] ? 'dk-on' : ''}`} aria-pressed={!on[3] && on[0] && on[1] && on[2]} title="Everything except vocals. Press again for the whole song" onClick={() => press('instrumental')}>INSTRUMENTAL</button>
        <button type="button" data-preset="vocalEcho" className="dk-btn" title="The vocals echo away (while playing)" onClick={() => press('vocalEcho')}>ECHO OUT</button>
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
