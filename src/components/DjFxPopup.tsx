// The small DJ FX window that opens under a deck
import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Square, X } from 'lucide-react';
import { addSounds, FxDeck, padInfo, playPad, setFxVolume, stopPads, togglePad, useDjFx } from '../utils/djfx';
import { DECK_COLOR, DECK_NUMBER } from './waveform';

function Knob({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const last = useRef<number | null>(null);
  return (
    <div className="fx-knob-wrap">
      <div
        className="fx-knob"
        role="slider"
        tabIndex={0}
        aria-label="DJ FX volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        title="Drag up or down, or use the mouse wheel. Double-click to reset"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = e.clientY; }}
        onPointerMove={(e) => {
          if (last.current === null) return;
          onChange(value + (last.current - e.clientY) / 130);
          last.current = e.clientY;
        }}
        onPointerUp={() => { last.current = null; }}
        onPointerCancel={() => { last.current = null; }}
        onWheel={(e) => onChange(value - Math.sign(e.deltaY) * 0.05)}
        onDoubleClick={() => onChange(0.8)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 0.05 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -0.05 : 0;
          if (!step) return;
          e.preventDefault();
          e.stopPropagation();
          onChange(value + step);
        }}
      >
        <i style={{ transform: `rotate(${-135 + value * 270}deg)` }} />
      </div>
      <span>VOL {Math.round(value * 100)}</span>
    </div>
  );
}

export function DjFxPopup({ deck, anchor, onClose }: { deck: FxDeck; anchor: HTMLElement; onClose: () => void }) {
  const { sounds, pads, volume } = useDjFx();
  const box = useRef<HTMLDivElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    const move = () => {
      const a = anchor.getBoundingClientRect();
      const b = box.current!.getBoundingClientRect();
      const below = a.bottom + 8;
      setPlace({
        left: Math.max(8, Math.min(window.innerWidth - b.width - 8, a.left + a.width / 2 - b.width / 2)),
        top: below + b.height <= window.innerHeight - 8 ? below : Math.max(8, a.top - b.height - 8),
      });
    };
    move();
    window.addEventListener('resize', move);
    return () => window.removeEventListener('resize', move);
  }, [anchor, pads[deck].length]);

  return createPortal(
    <div ref={box} id={`djfx-${deck.toLowerCase()}`} className="fx-pop" role="dialog" aria-label={`Deck ${DECK_NUMBER[deck]} DJ FX`} style={{ ...place, '--dk': DECK_COLOR[deck] } as React.CSSProperties}>
      <div className="fx-pop-head">
        <strong>DECK {DECK_NUMBER[deck]} DJ FX</strong>
        <button type="button" className="dk-btn" onClick={() => stopPads(deck)} title="Stop your sounds"><Square /></button>
        <button type="button" className="dk-btn" onClick={onClose} aria-label="Close DJ FX"><X /></button>
      </div>
      <div className="fx-pop-body">
        <div className="fx-pads">
          {pads[deck].map((id) => {
            const info = padInfo(id, sounds);
            if (!info) return null;
            return (
              <div key={id} className="fx-pad-wrap">
                <button type="button" className={`dk-btn fx-pad ${info.own ? 'fx-pad--own' : ''}`} onClick={() => playPad(deck, id).catch(() => setError(`Could not play ${info.name}.`))}>{info.name}</button>
                <button type="button" className="fx-pad-x" onClick={() => togglePad(deck, id)} aria-label={`Remove ${info.name} from this deck`} title="Remove from this deck"><X /></button>
              </div>
            );
          })}
          <button type="button" className="dk-btn fx-pad fx-pad--add" onClick={() => files.current?.click()} title="Add your own sounds from this computer"><Plus />ADD SOUND</button>
        </div>
        <Knob value={volume[deck]} onChange={(v) => setFxVolume(deck, v)} />
      </div>
      {error && <p className="fx-error">{error}</p>}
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
    </div>,
    document.body,
  );
}
