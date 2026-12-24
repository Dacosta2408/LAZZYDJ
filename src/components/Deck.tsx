import React, { useEffect, useRef, useState } from 'react';
import { useSettings } from '../utils/settings';
import { Play, Pause, SkipBack, SkipForward, X, Plus, Music, ArrowUpFromLine, RotateCcw } from 'lucide-react';
import { DeckState } from '../types';
import { DjFxPopup } from './DjFxPopup';
import { StemRow } from './StemRow';
import { HOT_CUE_COLORS } from '../utils/cueStore';
import { DECK_COLOR, DECK_NUMBER, drawWave, levelBetween, peaksFor, useAnimatedCanvas, waveStep } from './waveform';

export interface DeckProps {
  deck: DeckState;
  mirrored?: boolean;
  isSynced: boolean;
  onPlayPause: () => void;
  onCue: () => void;
  onSync: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onEject: () => void;
  onRestart: () => void;
  onPitchChange: (pitch: number) => void;
  onKeyLockToggle: () => void;
  onHotCue: (index: number, andPlay?: boolean) => void;
  onClearHotCue: (index: number) => void;
  onToggleLoop: () => void;
  onSetLoopLength: (beats: number) => void;
  onVolumeChange: (volume: number) => void;
  onScrub: (deltaSeconds: number) => void;
  onSeek: (time: number) => void;
  crossfaderSide?: 'A' | 'B' | 'THRU';
  onCrossfaderSide?: () => void;
}

const LOOP_LENGTHS = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16];
const LOOP_LABEL: Record<number, string> = { 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' };
const PITCH_RANGES = [8, 16, 50];

export const formatDeckTime = (seconds: number) => {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
};

export const Deck: React.FC<DeckProps> = (props) => {
  const { deck, mirrored } = props;
  const id = deck.deckId;
  const key = id.toLowerCase();
  const track = deck.track;
  const duration = track?.duration || 0;
  const time = track ? Math.min(deck.currentTime, duration) : 0;
  const color = DECK_COLOR[id];

  const { tempoRange } = useSettings();
  const [range, setRange] = useState<number>(tempoRange);
  useEffect(() => setRange(tempoRange), [tempoRange]);
  const shownRange = PITCH_RANGES.find((r) => r >= Math.max(range, Math.abs(deck.tempoPitch) - 0.01)) ?? 50;

  const overview = useAnimatedCanvas((ctx, width, height) => {
    if (!track) return;
    const peaks = track.audioBuffer ? peaksFor(track.audioBuffer) : null;
    const saved = track.waveformData ?? [];
    const top = Math.max(0.01, ...saved);
    const step = waveStep();
    const count = Math.floor(width / step);
    const played = (time / duration) * width;
    const bars: Array<[number, number]> = [];
    for (let i = 0; i < count; i++) {
      const amp = peaks
        ? levelBetween(peaks, (i / count) * duration, ((i + 1) / count) * duration)
        : (saved[Math.floor((i / count) * saved.length)] ?? 0) / top;
      bars.push([i * step, amp]);
    }
    drawWave(ctx, bars, { center: height / 2, size: height, from: 0, to: width });
    // Dim the part already played
    ctx.fillStyle = 'rgba(12, 17, 27, 0.6)';
    ctx.fillRect(0, 0, played, height);
    const x = (t: number) => (t / duration) * width;
    if (deck.loopActive) {
      ctx.fillStyle = 'rgba(74, 222, 128, 0.4)';
      ctx.fillRect(x(deck.loopStart), 0, Math.max(2, x(deck.loopEnd - deck.loopStart)), height);
    }
    const marker = (t: number, fill: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(x(t) - 5, height);
      ctx.lineTo(x(t) + 5, height);
      ctx.lineTo(x(t), height - 8);
      ctx.fill();
    };
    deck.hotCues.forEach((cue) => cue && marker(cue.time, cue.color));
    marker(deck.cuePoint, '#ffffff');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(played - 1, 0, 2, height);
  });

  const drag = useRef<number | null>(null);
  const [fxAnchor, setFxAnchor] = useState<HTMLElement | null>(null);
  const angleOf = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2);
  };
  const handlePlatterMove = (e: React.PointerEvent) => {
    if (drag.current === null) return;
    const angle = angleOf(e);
    let delta = angle - drag.current;
    if (delta > Math.PI) delta -= 2 * Math.PI;
    if (delta < -Math.PI) delta += 2 * Math.PI;
    drag.current = angle;
    props.onScrub((delta / (2 * Math.PI)) * 1.8);
  };

  // A platter turns at 33 rpm
  const turn = (time * 200) % 360;
  const progress = duration ? time / duration : 0;

  return (
    <section
      id={`deck-${key}-container`}
      data-deck={id}
      className={`dk ${mirrored ? 'dk--mirrored' : ''} ${deck.isPlaying ? 'dk--playing' : ''}`}
      style={{ '--dk': color } as React.CSSProperties}
    >
      <header className="dk-head">
        <div className="dk-number">{DECK_NUMBER[id]}</div>
        <div className="dk-title">
          <div className="dk-names">
            <strong>{track ? track.title : 'Drop a song here'}</strong>
            <span>{track ? track.artist : 'or load one from the library'}</span>
          </div>
          <canvas
            id={`deck-${key}-waveform`}
            ref={overview}
            className="dk-overview"
            title="Click to jump to that spot"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              if (track) props.onSeek(((e.clientX - r.left) / r.width) * duration);
            }}
          />
        </div>
        <div className="dk-readout">
          <strong>{track ? deck.bpm.toFixed(1) : '--'}</strong>
          <span>{track ? deck.camelotKey : ''}</span>
          <em className={deck.isPlaying && duration - time < 30 ? 'dk-ending' : ''}>-{formatDeckTime(duration - time)}</em>
        </div>
      </header>

      <div className="dk-body">
        <div className="dk-controls">
          <div className="dk-transport">
            <button id={`deck-${key}-sync-btn`} className={`dk-btn ${props.isSynced ? 'dk-on' : ''}`} onClick={props.onSync} disabled={!track} title="Match tempo and beat with the other playing deck">SYNC</button>
            <button id={`deck-${key}-cue-btn`} className="dk-btn dk-cue" onClick={props.onCue} disabled={!track} title="Playing: stop and go back to the cue point. Stopped: set the cue point here">CUE</button>
            <button className="dk-btn" onClick={props.onPrevious} disabled={!track} title="Back to the start, or load the previous song" aria-label="Previous"><SkipBack /></button>
            <button id={`deck-${key}-play-btn`} className={`dk-btn dk-play ${deck.isPlaying ? 'dk-on' : ''}`} onClick={props.onPlayPause} disabled={!track} aria-label={deck.isPlaying ? 'Pause' : 'Play'} title={deck.isPlaying ? 'Pause' : 'Play'}>
              {deck.isPlaying ? <Pause /> : <Play />}
            </button>
            <button className="dk-btn" onClick={props.onNext} disabled={!track || deck.isPlaying} title={deck.isPlaying ? 'Pause the deck to load the next song' : 'Load the next song'} aria-label="Next"><SkipForward /></button>
          </div>

          <div className="dk-cues">
            {[0, 1, 2, 3].map((i) => {
              const cue = deck.hotCues[i];
              return (
                <div className="dk-cue-row" key={i}>
                  <button id={`deck-${key}-hotcue-${i + 1}`} className="dk-btn dk-cue-number" style={cue ? { background: HOT_CUE_COLORS[i], color: '#0b0f17' } : undefined} onClick={() => props.onHotCue(i)} disabled={!track} title={cue ? 'Jump to this hot cue' : 'Save a hot cue here'}>{i + 1}</button>
                  <button className="dk-btn" onClick={() => props.onHotCue(i, true)} disabled={!cue} title="Play from this hot cue" aria-label={`Play hot cue ${i + 1}`}><Play /></button>
                  <button className="dk-cue-time" style={{ borderLeftColor: cue ? HOT_CUE_COLORS[i] : undefined }} onClick={() => props.onHotCue(i)} disabled={!track}>{cue ? formatDeckTime(cue.time) : ''}</button>
                  <button className="dk-btn" onClick={() => (cue ? props.onClearHotCue(i) : props.onHotCue(i))} disabled={!track} title={cue ? 'Delete hot cue' : 'Save a hot cue here'} aria-label={cue ? `Delete hot cue ${i + 1}` : `Set hot cue ${i + 1}`}>{cue ? <X /> : <Plus />}</button>
                </div>
              );
            })}
          </div>

          <StemRow deck={id} track={track} />

          <div className="dk-loops">
            <button className={`dk-btn dk-loop-toggle ${deck.loopActive ? 'dk-on' : ''}`} onClick={props.onToggleLoop} disabled={!track} title="Turn the loop on or off">LOOP</button>
            {LOOP_LENGTHS.map((beats) => (
              <button key={beats} className={`dk-btn ${deck.loopLength === beats ? (deck.loopActive ? 'dk-on' : 'dk-picked') : ''}`} onClick={() => props.onSetLoopLength(beats)} disabled={!track} title={`Loop ${LOOP_LABEL[beats] ?? beats} beat${beats > 1 ? 's' : ''}`}>
                {LOOP_LABEL[beats] ?? beats}
              </button>
            ))}
          </div>
        </div>

        <div className="dk-platter-area">
          <button id={`deck-${key}-keylock-btn`} className={`dk-btn dk-corner dk-tl ${deck.keyLock ? 'dk-on' : ''}`} onClick={props.onKeyLockToggle} aria-pressed={deck.keyLock} title="Key lock: change tempo without changing pitch" aria-label="Key lock"><Music /></button>
          <button className="dk-btn dk-corner dk-tr" onClick={() => setRange(PITCH_RANGES[(PITCH_RANGES.indexOf(shownRange) + 1) % 3])} title="Change the tempo slider range">±{shownRange}</button>
          <button className="dk-btn dk-corner dk-bl" onClick={props.onRestart} disabled={!track} title="Back to the start of the song" aria-label="Restart"><RotateCcw /></button>
          <button className="dk-btn dk-corner dk-br" onClick={props.onEject} disabled={!track || deck.isPlaying} title={deck.isPlaying ? 'Pause the deck to eject' : 'Eject the song'} aria-label="Eject"><ArrowUpFromLine /></button>
          <button id={`deck-${key}-djfx-btn`} className={`dk-btn dk-djfx ${fxAnchor ? 'dk-on' : ''}`} onClick={(e) => { const button = e.currentTarget; setFxAnchor((open) => (open ? null : button)); }} aria-expanded={!!fxAnchor} title="Your sound pads for this deck">DJ FX</button>
          {fxAnchor && <DjFxPopup deck={id} anchor={fxAnchor} onClose={() => setFxAnchor(null)} />}

          <div
            id={`jogwheel-deck-${key}`}
            className="dk-platter"
            title="Drag around the platter to move through the song"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = angleOf(e); }}
            onPointerMove={handlePlatterMove}
            onPointerUp={() => { drag.current = null; }}
            onPointerCancel={() => { drag.current = null; }}
          >
            <svg className="dk-rings" viewBox="0 0 200 200" aria-hidden="true">
              <circle className="dk-bezel" cx="100" cy="100" r="98" />
              <circle className="dk-glow" cx="100" cy="100" r="92" />
              <circle className="dk-fine" cx="100" cy="100" r="84" pathLength="360" />
              {Array.from({ length: 12 }, (_, i) => (
                <line key={i} className="dk-major" x1="100" y1="12" x2="100" y2="21" transform={`rotate(${i * 30} 100 100)`} />
              ))}
              <circle className="dk-groove" cx="100" cy="100" r="76" />
              {Array.from({ length: 24 }, (_, i) =>
                i % 2 ? (
                  <circle key={i} className="dk-dot" cx="100" cy="28.5" r="1.3" transform={`rotate(${i * 15} 100 100)`} />
                ) : (
                  <line key={i} className="dk-minor" x1="100" y1="26" x2="100" y2="32" transform={`rotate(${i * 15} 100 100)`} />
                ),
              )}
              <circle className="dk-halo" cx="100" cy="100" r="71" />
              <circle className="dk-track" cx="100" cy="100" r="64" />
              <circle className="dk-done" cx="100" cy="100" r="64" pathLength="100" strokeDasharray={`${progress * 100} 100`} transform="rotate(-90 100 100)" />
            </svg>
            <div className="dk-vinyl" />
            <div className="dk-beat" key={Math.round(deck.bpm)} style={{ animationDuration: `${60 / (deck.bpm || 120)}s` }} />
            <div className="dk-needle" style={{ transform: `rotate(${turn}deg)` }} />
            <div className="dk-dial">
              <div className="dk-dial-bpm">{track ? deck.bpm.toFixed(1) : '--'}</div>
              <div className="dk-dial-pitch">{deck.tempoPitch >= 0 ? '+' : ''}{deck.tempoPitch.toFixed(1)}%</div>
              <div className="dk-dial-time">{formatDeckTime(time)}</div>
              <div className="dk-dial-time dk-dim">{formatDeckTime(duration - time)}</div>
            </div>
          </div>
        </div>

        <div className="dk-fader dk-fader--tempo">
          <span>TEMPO</span>
          <div className="dk-tempo">
            <div className="dk-scale" aria-hidden="true">
              {Array.from({ length: 17 }, (_, i) => (
                <i key={i} className={i === 8 ? 'dk-tick-mid' : i % 4 === 0 ? 'dk-tick-big' : ''}>
                  {i === 0 ? `+${shownRange}` : i === 8 ? '0' : i === 16 ? `−${shownRange}` : ''}
                </i>
              ))}
            </div>
            <input id={`deck-${key}-tempo-slider`} className="dk-slider" type="range" min={-shownRange} max={shownRange} step={0.1} value={deck.tempoPitch} onChange={(e) => { const value = parseFloat(e.target.value); props.onPitchChange(Math.abs(value) < shownRange * 0.025 ? 0 : value); }} onDoubleClick={() => props.onPitchChange(0)} disabled={!track} title="Tempo. Double-click to reset" aria-label={`Deck ${DECK_NUMBER[id]} tempo`} />
          </div>
          <button id={`deck-${key}-tempo-reset`} className="dk-btn dk-reset" onClick={() => props.onPitchChange(0)} disabled={!track || Math.abs(deck.tempoPitch) < 0.05} title="Put the tempo back to the song's own speed">RESET</button>
        </div>

        <div className="dk-fader">
          <span>VOL</span>
          <div className="dk-volume">
            <div className="dk-meter"><i style={{ height: `${Math.min(100, ((deck.vuMeter.left + deck.vuMeter.right) / 2) * 100)}%` }} /></div>
            <input id={`deck-${key}-volume`} className="dk-slider" type="range" min={0} max={1} step={0.01} value={deck.volume} onChange={(e) => props.onVolumeChange(parseFloat(e.target.value))} onDoubleClick={() => props.onVolumeChange(1)} aria-label={`Deck ${DECK_NUMBER[id]} volume`} title="Volume. Double-click for full" />
          </div>
          {props.onCrossfaderSide ? (
            <button className="dk-btn" onClick={props.onCrossfaderSide} title="Which side of the crossfader this deck is on">{props.crossfaderSide === 'A' ? 'L' : props.crossfaderSide === 'B' ? 'R' : 'THRU'}</button>
          ) : (
            <b>{Math.round(deck.volume * 100)}</b>
          )}
        </div>
      </div>
    </section>
  );
};
