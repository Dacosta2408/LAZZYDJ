// Library view for managing DJ FX sounds and which decks they sit on
import React, { useRef, useState } from 'react';
import { Check, Pencil, Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { addSounds, deleteSound, FX_DECKS, FxDeck, padInfo, playPad, renameSound, resetPads, togglePad, useDjFx } from '../../utils/djfx';
import { DECK_COLOR, DECK_NUMBER } from '../waveform';

export function DjFxManager({ deck, onDeck }: { deck: FxDeck; onDeck: (deck: FxDeck) => void }) {
  const { sounds, pads } = useDjFx();
  const files = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState('');

  return (
    <div id="djfx-manager" className="lib-table lib-pane">
      <div className="lib-pane-head">
        <strong>DJ FX</strong>
        <div className="lib-seg" role="group" aria-label="Deck">
          {FX_DECKS.map((d) => (
            <button key={d} type="button" className={deck === d ? 'is-on' : ''} style={{ '--dk': DECK_COLOR[d] } as React.CSSProperties} onClick={() => onDeck(d)}>DECK {DECK_NUMBER[d]}</button>
          ))}
        </div>
        <span className="lib-spacer" />
        <button type="button" className="lib-key" onClick={() => resetPads(deck)} title="Put back the 8 built-in sounds"><RotateCcw />Reset deck</button>
        <button type="button" className="lib-key lib-key--go" onClick={() => files.current?.click()}><Plus />Add sounds from PC</button>
      </div>
      <div className="lib-pane-body">
        <h4>Pads on deck {DECK_NUMBER[deck]} (click to hear)</h4>
        <div className="lib-chips">
          {pads[deck].map((id) => {
            const info = padInfo(id, sounds);
            return info && <button key={id} type="button" className="lib-key" onClick={() => playPad(deck, id).catch(() => setError(`Could not play ${info.name}.`))}><Play />{info.name}</button>;
          })}
          {pads[deck].length === 0 && <p>No sounds on this deck.</p>}
        </div>

        <h4>My sounds ({sounds.length})</h4>
        {sounds.length === 0 && <p>Add WAV, MP3 or other sound files, then tick the decks that should have them.</p>}
        {sounds.map((s) => (
          <div key={s.id} className="lib-item">
            <button type="button" className="lib-key" onClick={() => playPad(deck, s.id).catch(() => setError(`Could not play ${s.name}.`))} aria-label={`Play ${s.name}`}><Play /></button>
            {editing?.id === s.id ? (
              <form className="lib-item-name" onSubmit={(e) => { e.preventDefault(); if (editing.name.trim()) renameSound(s.id, editing.name.trim()); setEditing(null); }}>
                <input autoFocus value={editing.name} onChange={(e) => setEditing({ id: s.id, name: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setEditing(null)} />
                <button type="submit" className="lib-key" aria-label="Save name"><Check /></button>
              </form>
            ) : (
              <span className="lib-item-name">{s.name}</span>
            )}
            <span className="lib-muted">Decks</span>
            {FX_DECKS.map((d) => (
              <button key={d} type="button" className={`lib-key lib-deck ${pads[d].includes(s.id) ? 'is-on' : ''}`} style={{ '--dk': DECK_COLOR[d] } as React.CSSProperties} aria-pressed={pads[d].includes(s.id)} onClick={() => togglePad(d, s.id)}>{DECK_NUMBER[d]}</button>
            ))}
            <button type="button" className="lib-key" onClick={() => setEditing({ id: s.id, name: s.name })} title="Rename"><Pencil /></button>
            <button type="button" className="lib-key" onClick={() => window.confirm(`Delete "${s.name}" from DJ FX? The original file is not deleted.`) && deleteSound(s.id)} title="Delete"><Trash2 /></button>
          </div>
        ))}
        {error && <p className="fx-error">{error}</p>}
      </div>
      <input
        ref={files}
        type="file"
        multiple
        accept="audio/*,.mp3,.wav,.flac,.aac,.ogg,.m4a,.aif,.aiff"
        className="hidden"
        onChange={async (e) => {
          const picked = Array.from(e.target.files ?? []) as File[];
          e.target.value = '';
          const failed = await addSounds(picked, deck);
          setError(failed.length ? `Could not read: ${failed.join(', ')}` : '');
        }}
      />
    </div>
  );
}
