import React, { useEffect, useRef, useState } from 'react';
import { useSettings } from '../utils/settings';
import { audioEngine } from '../audio/audioEngine';
import { gridFor } from '../audio/beatGrid';
import { FX_LIST, FxName, ONE_SHOTS } from '../audio/fxRack';
import { DeckState } from '../types';
import { DECK_COLOR, DECK_NUMBER, DeckId, drawWave, levelBetween, peaksFor, useAnimatedCanvas, waveStep } from './waveform';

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
const TICKS = Array.from({ length: 11 }, (_, i) => i);

export const CenterConsole: React.FC<CenterConsoleProps> = (props) => {
  const { decks, crossfader } = props;
  const [fxOn, setFxOn] = useState<FxName[]>(() => FX_LIST.map((fx) => fx.name).filter((name) => audioEngine.fx?.isOn(name)));
  const drag = useRef<{ y: number; deckId: DeckId } | null>(null);
  const fadeTimer = useRef(0);
  const { fadeBeats, effectsOff } = useSettings();
  const columns = [...decks].sort((a, b) => (a.deckId < b.deckId ? -1 : 1));
  const tempo = (decks.find((d) => d.isPlaying) ?? decks[0])?.bpm || 120;

  const stopFade = () => window.clearInterval(fadeTimer.current);
  useEffect(() => stopFade, []);

  // Move the crossfader smoothly to one side over the chosen number of beats
  const fadeTo = (target: number) => {
    stopFade();
    const from = crossfader;
    const length = (fadeBeats * 60000) / tempo;
    const started = performance.now();
    fadeTimer.current = window.setInterval(() => {
      const p = Math.min(1, (performance.now() - started) / length);
      props.onCrossfaderChange(from + (target - from) * p);
      if (p >= 1) stopFade();
    }, 30);
  };

  const moveCrossfader = (value: number) => {
    stopFade();
    // Snap to the middle when close to it
    props.onCrossfaderChange(Math.abs(value) < 0.04 ? 0 : value);
  };

  const [page, setPage] = useState(0);
  const usable = FX_LIST.filter((fx) => !effectsOff.includes(fx.name));
  const pages = Math.max(1, Math.ceil(usable.length / 8));
  const current = Math.min(page, pages - 1);
  const shown = usable.slice(current * 8, current * 8 + 8);
  const hiddenOn = usable.some((fx) => fxOn.includes(fx.name) && !shown.includes(fx));

  // Effects switched off in Settings stop straight away
  useEffect(() => {
    effectsOff.forEach((name) => audioEngine.fx?.set(name as FxName, false, 120));
    setFxOn((list) => list.filter((name) => !effectsOff.includes(name)));
  }, [effectsOff]);

  // Brake is a one-off: the music winds down and stops. With echo, the last beat rings on.
  const brake = (withEcho: boolean) => {
    const beat = 60 / tempo;
    if (withEcho && !fxOn.includes('echo')) {
      audioEngine.fx?.set('echo', true, tempo);
      window.setTimeout(() => audioEngine.fx?.set('echo', false, tempo), beat * 6000);
    }
    audioEngine.brake(beat * 2);
  };

  const toggleFx = (name: FxName) => {
    const on = !fxOn.includes(name);
    audioEngine.fx?.set(name, on, tempo);
    setFxOn((list) => (on ? [...list, name] : list.filter((n) => n !== name)));
  };

  const allFxOff = () => {
    audioEngine.fx?.allOff();
    audioEngine.resetEffects();
    setFxOn([]);
  };

  const canvasRef = useAnimatedCanvas((ctx, width, height) => {
    const column = width / columns.length;
    const middle = height / 2;
    const perSecond = height / SECONDS_SHOWN;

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

      // Bars stay attached to the song, so they glide instead of flickering
      const span = (waveStep() / perSecond) * rate;
      const bars: Array<[number, number]> = [];
      for (let i = Math.floor(timeAt(0) / span); i * span < timeAt(height); i++) {
        const amp = levelBetween(peaks, i * span, (i + 1) * span);
        if (amp) bars.push([yAt(i * span), amp]);
      }
      drawWave(ctx, bars, { center, size: column - 8, from: 0, to: height, vertical: true });
      // A thin line at the start of every bar
      const grid = gridFor(track);
      const bar = (60 / grid.bpm) * 4;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      for (let n = Math.ceil((timeAt(0) - grid.offset) / bar); grid.offset + n * bar < timeAt(height); n++) {
        const y = yAt(grid.offset + n * bar);
        ctx.fillRect(left + 1, y, 6, 1);
        ctx.fillRect(left + column - 7, y, 6, 1);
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

  const four = columns.length > 2;
  const leftName = four ? '1 + 3' : 'DECK 1';
  const rightName = four ? '2 + 4' : 'DECK 2';

  return (
    <div className={`cc ${four ? '' : 'cc--two'}`} id="center-console">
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

      <div className="cc-pages" role="group" aria-label="Effect page">
        <button id="fx-page-prev" onClick={() => setPage((current + pages - 1) % pages)} disabled={pages < 2} aria-label="Previous effects">‹</button>
        <span className={hiddenOn ? 'has-on' : ''}>EFFECTS {current + 1}/{pages}</span>
        <button id="fx-page-next" onClick={() => setPage((current + 1) % pages)} disabled={pages < 2} aria-label="Next effects">›</button>
      </div>
      <div className="cc-fx">
        {shown.map((fx) => (ONE_SHOTS.includes(fx.name) ? (
          <button key={fx.name} id={`fx-${fx.name}`} className="dk-btn" onClick={() => brake(fx.name === 'echobrake')} title={fx.name === 'brake' ? 'The music winds down and stops. Press play to carry on' : 'Brake with an echo tail'}>{fx.label}</button>
        ) : (
          <button key={fx.name} id={`fx-${fx.name}`} className={`dk-btn ${fxOn.includes(fx.name) ? 'dk-on' : ''}`} onClick={() => toggleFx(fx.name)} aria-pressed={fxOn.includes(fx.name)} title={`${fx.label}: click to turn on, click again to turn off`}>{fx.label}</button>
        )))}
      </div>
      <div className="cc-row">
        <button className="dk-btn" onClick={() => props.onCloneDeck('A', 'B')} title="Copy the song and position from deck 1 to deck 2 (deck 2 must be stopped)">1 → 2</button>
        <button id="btn-mix-now" className="dk-btn cc-mix" onClick={props.onMixNow} title="Start auto mix, or mix to the next song now">MIX NOW</button>
        <button className="dk-btn" onClick={allFxOff} title="Turn off every effect">FX OFF</button>
        <button className="dk-btn" onClick={() => props.onCloneDeck('B', 'A')} title="Copy the song and position from deck 2 to deck 1 (deck 1 must be stopped)">1 ← 2</button>
      </div>

      <div className="cc-manual">
        <div className="cc-title">MANUAL MIX</div>
        <div className="cc-xfader">
          <div className="cc-ticks" aria-hidden="true">
            {TICKS.map((i) => <i key={i} className={i === 5 ? 'cc-tick-mid' : ''} />)}
          </div>
          <input id="crossfader" type="range" min={-1} max={1} step={0.01} value={crossfader} onChange={(e) => moveCrossfader(parseFloat(e.target.value))} onDoubleClick={() => moveCrossfader(0)} aria-label="Crossfader" title="Crossfader. Double-click to center" />
        </div>
        <div className="cc-ends">
          <span style={{ color: DECK_COLOR.A }}>{leftName}</span>
          <span>CENTER</span>
          <span style={{ color: DECK_COLOR.B }}>{rightName}</span>
        </div>
        <div className="cc-row">
          <button id="btn-fade-left" className="dk-btn" onClick={() => fadeTo(-1)} title={`Fade smoothly to ${leftName} over ${fadeBeats} beats`}>◀ FADE</button>
          <button id="btn-xfader-center" className="dk-btn" onClick={() => moveCrossfader(0)} title="Put the crossfader in the middle">CENTER</button>
          <button id="btn-fade-right" className="dk-btn" onClick={() => fadeTo(1)} title={`Fade smoothly to ${rightName} over ${fadeBeats} beats`}>FADE ▶</button>
        </div>
        <label className="cc-slider">
          <span>MASTER</span>
          <input id="console-master" type="range" min={0} max={1} step={0.01} value={props.masterVolume} onChange={(e) => props.onMasterVolumeChange(parseFloat(e.target.value))} aria-label="Master volume" />
          <span className={props.masterVu.isClipping ? 'cc-clip' : ''}>{Math.round(props.masterVolume * 100)}</span>
        </label>
      </div>
    </div>
  );
};
