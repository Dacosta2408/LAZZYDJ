// The four decks in small form, shown above the library in full library view
import React from 'react';
import { Minimize2, Pause, Play } from 'lucide-react';
import { DeckState } from '../types';
import { DECK_COLOR, DECK_NUMBER, DeckId } from './waveform';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

interface Props {
  decks: DeckState[];
  onPlayPause: (id: DeckId) => void;
  onSeek: (id: DeckId, time: number) => void;
  onRestore: () => void;
}

export const LibraryDeckStrip: React.FC<Props> = ({ decks, onPlayPause, onSeek, onRestore }) => (
  <div className="lds">
    {decks.map((deck) => {
      const id = deck.deckId as DeckId;
      const track = deck.track;
      const duration = track?.duration || 0;
      return (
        <div key={id} id={`strip-deck-${id.toLowerCase()}`} data-deck={id} className={`lds-card ${deck.isPlaying ? 'lds-card--on' : ''}`} style={{ '--dk': DECK_COLOR[id] } as React.CSSProperties}>
          <b className="lds-number">{DECK_NUMBER[id]}</b>
          <button className={`dk-btn lds-play ${deck.isPlaying ? 'dk-on' : ''}`} onClick={() => onPlayPause(id)} disabled={!track} aria-label={`${deck.isPlaying ? 'Pause' : 'Play'} deck ${DECK_NUMBER[id]}`}>
            {deck.isPlaying ? <Pause /> : <Play />}
          </button>
          <div className="lds-info">
            <strong>{track ? track.title : 'Empty: press ' + DECK_NUMBER[id] + ' on a song, or drag one here'}</strong>
            <span>{track ? `${deck.bpm.toFixed(1)} BPM · -${clock(Math.max(0, duration - deck.currentTime))}` : ''}</span>
            <div
              className="lds-progress"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                if (track) onSeek(id, ((e.clientX - r.left) / r.width) * duration);
              }}
            >
              <i style={{ width: `${duration ? (deck.currentTime / duration) * 100 : 0}%` }} />
            </div>
          </div>
        </div>
      );
    })}
    <button id="btn-exit-full-library" className="dk-btn lds-exit" onClick={onRestore}><Minimize2 /> SHOW DECKS</button>
  </div>
);
