import React, { useRef, useState } from 'react';
import { audioEngine } from '../audio/audioEngine';
import { gridFor } from '../audio/beatGrid';
import { DeckState } from '../types';
import { DECK_COLOR, DECK_NUMBER, DeckId, peakBetween, peaksFor, rainbow, useAnimatedCanvas } from './waveform';

interface CenterConsoleProps {
  decks: DeckState[];
  crossfader: number;
  onCrossfaderChange: (value: number) => void;
  masterVolume: number;
  onMasterVolumeChange: (value: number) => void;
  masterVu: { left: number; right: number; isClipping: boolean };
  onScrub: (deckId: DeckId, deltaSeconds: number) => void;
  onMixNow: () => void;
  onCloneDeck: (from: DeckId, to: DeckId) => void;
}

const SECONDS_SHOWN = 6;
const FX = [
  { preset: 'echoOut', label: 'ECHO' },
  { preset: 'reverbTail', label: 'REVERB' },
  { preset: 'buildUp', label: 'BUILD' },
] as const;

export const CenterConsole: React.FC<CenterConsoleProps> = (props) => {
  const { decks } = props;
  const [activeFx, setActiveFx] = useState<string | null>(null);
  const fxTimer = useRef(0);
  const drag = useRef<{ y: number; deckId: DeckId } | null>(null);
  const columns = [...decks].sort((a, b) => (a.deckId < b.deckId ? -1 : 1));

  const canvasRef = useAnimatedCanvas((ctx, width, height) => {
    const column = width / columns.length;
    const middle = height / 2;
    const perSecond = height / SECONDS_SHOWN;
    const gradient = rainbow(ctx, 0, 0, 0, height);

    columns.forEach((deck, index) => {
      const left = index * column;
      const center = left + column / 2;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.fillRect(left, 0, 1, height);

      const live = audioEngine.getDeck(deck.deckId);
      const track = live?.track;
      if (!track?.audioBuffer) return;
      const now = audioEngine.getCurrentTime(deck.deckId);
      const rate = live.playbackRate * live.timeStretchRatio;
      const peaks = peaksFor(track.audioBuffer);
      const timeAt = (y: number) => now + ((y - middle) / perSecond) * rate;
      const yAt = (t: number) => middle + ((t - now) / rate) * perSecond;

      if (live.loop) {
        ctx.fillStyle = 'rgba(74, 222, 128, 0.2)';
        ctx.fillRect(left, yAt(live.loop.start), column, yAt(live.loop.end) - yAt(live.loop.start));
      }

      ctx.fillStyle = gradient;
      for (let y = 0; y < height; y += 3) {
        const amp = peakBetween(peaks, timeAt(y), timeAt(y + 3));
        if (!amp) continue;
        const w = Math.max(2, amp * (column - 10));
        ctx.fillRect(center - w / 2, y, w, 2);
      }

      const grid = gridFor(track);
      const beat = 60 / grid.bpm;
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'left';
      for (let n = Math.ceil((timeAt(0) - grid.offset) / beat); grid.offset + n * beat < timeAt(height); n++) {
        const y = yAt(grid.offset + n * beat);
        const bar = n % 4 === 0;
        ctx.fillStyle = bar ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.25)';
        ctx.fillRect(left + 1, y, bar ? column - 2 : 7, 1);
        ctx.fillRect(left + column - 8, y, 7, 1);
        if (bar && n >= 0) ctx.fillText(String(n / 4 + 1), left + 4, y - 2);
      }

      deck.hotCues.forEach((cue) => {
        if (!cue) return;
        ctx.fillStyle = cue.color;
        ctx.fillRect(left, yAt(cue.time) - 1, column, 2);
      });
    });

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, middle - 1, width, 2);
  });

  const deckAt = (e: React.PointerEvent): DeckId => {
    const r = e.currentTarget.getBoundingClientRect();
    return columns[Math.min(columns.length - 1, Math.floor(((e.clientX - r.left) / r.width) * columns.length))].deckId;
  };

  const triggerFx = (preset: (typeof FX)[number]['preset']) => {
    window.clearTimeout(fxTimer.current);
    setActiveFx(preset);
    audioEngine.applyTransitionPreset(preset, 'master', 3);
    fxTimer.current = window.setTimeout(() => setActiveFx(null), 3000);
  };

  const resetFx = () => {
    window.clearTimeout(fxTimer.current);
    setActiveFx(null);
    audioEngine.resetEffects();
  };

  return (
    <div className="cc" id="center-console">
      <div className="cc-labels">
        {columns.map((deck) => (
          <span key={deck.deckId} style={{ color: DECK_COLOR[deck.deckId] }}>{DECK_NUMBER[deck.deckId]}</span>
        ))}
      </div>
      <div className="cc-waves">
        <canvas
          id="vertical-waveforms"
          ref={canvasRef}
          title="Drag up or down to move through a song"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, deckId: deckAt(e) }; }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const perPixel = SECONDS_SHOWN / e.currentTarget.getBoundingClientRect().height;
            props.onScrub(drag.current.deckId, (drag.current.y - e.clientY) * perPixel);
            drag.current.y = e.clientY;
          }}
          onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
        />
      </div>

      <div className="cc-row cc-fx">
        {FX.map((fx) => (
          <button key={fx.preset} className={`dk-btn ${activeFx === fx.preset ? 'dk-on' : ''}`} onClick={() => triggerFx(fx.preset)} title={`${fx.label} effect for 3 seconds`}>{fx.label}</button>
        ))}
        <button className="dk-btn" onClick={resetFx} title="Turn off all effects">RESET</button>
      </div>
      <div className="cc-row">
        <button className="dk-btn" onClick={() => props.onCloneDeck('A', 'B')} title="Copy the song and position from deck 1 to deck 2 (deck 2 must be stopped)">1 → 2</button>
        <button id="btn-mix-now" className="dk-btn cc-mix" onClick={props.onMixNow} title="Start auto mix, or mix to the next song now">MIX NOW</button>
        <button className="dk-btn" onClick={() => props.onCloneDeck('B', 'A')} title="Copy the song and position from deck 2 to deck 1 (deck 1 must be stopped)">1 ← 2</button>
      </div>

      <label className="cc-slider">
        <span>L</span>
        <input id="crossfader" type="range" min={-1} max={1} step={0.01} value={props.crossfader} onChange={(e) => props.onCrossfaderChange(parseFloat(e.target.value))} onDoubleClick={() => props.onCrossfaderChange(0)} aria-label="Crossfader" title="Crossfader. Double-click to center" />
        <span>R</span>
      </label>
      <label className="cc-slider">
        <span>MASTER</span>
        <input id="console-master" type="range" min={0} max={1} step={0.01} value={props.masterVolume} onChange={(e) => props.onMasterVolumeChange(parseFloat(e.target.value))} aria-label="Master volume" />
        <span className={props.masterVu.isClipping ? 'cc-clip' : ''}>{Math.round(props.masterVolume * 100)}</span>
      </label>
    </div>
  );
};
