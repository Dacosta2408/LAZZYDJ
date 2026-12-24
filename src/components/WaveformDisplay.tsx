import React, { useRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import { gridFor } from '../audio/beatGrid';
import { AutoMixConfig, DeckState } from '../types';
import { DECK_COLOR, DECK_NUMBER, drawWave, levelBetween, peaksFor, setWaveStyle, useAnimatedCanvas, useWaveStyle, WAVE_STYLES, waveStep } from './waveform';

interface WaveformDisplayProps {
  decks: DeckState[];
  automix: AutoMixConfig;
  isVisible?: boolean;
  onToggleVisible?: () => void;
}

const SECONDS_SHOWN = 12;
// The play line sits left of center, so more of what is coming up is on screen
const PLAYHEAD = 0.3;

const Lane: React.FC<{ deck: DeckState }> = ({ deck }) => {
  const id = deck.deckId;
  const canvasRef = useAnimatedCanvas((ctx, width, h) => {
    const live = audioEngine.getDeck(id);
    const track = live?.track;
    if (!track?.audioBuffer) return;
    const now = audioEngine.getCurrentTime(id);
    const rate = live.playbackRate * live.timeStretchRatio;
    const perSecond = width / SECONDS_SHOWN;
    const peaks = peaksFor(track.audioBuffer);
    const timeAt = (x: number) => now + ((x - width * PLAYHEAD) / perSecond) * rate;
    const xAt = (t: number) => width * PLAYHEAD + ((t - now) / rate) * perSecond;

    if (live.loop) {
      ctx.fillStyle = 'rgba(74, 222, 128, 0.2)';
      ctx.fillRect(xAt(live.loop.start), 0, xAt(live.loop.end) - xAt(live.loop.start), h);
    }
    // Bars stay attached to the song, so they glide instead of flickering
    const span = (waveStep() / perSecond) * rate;
    const bars: Array<[number, number]> = [];
    for (let i = Math.floor(timeAt(0) / span); i * span < timeAt(width); i++) {
      const amp = levelBetween(peaks, i * span, (i + 1) * span);
      if (amp) bars.push([xAt(i * span), amp]);
    }
    drawWave(ctx, bars, { center: h / 2, size: h - 2, from: Math.max(0, xAt(0)), to: Math.max(0, Math.min(width, xAt(track.duration))) });
    // A short mark at the start of every bar of music
    const grid = gridFor(track);
    const bar = (60 / grid.bpm) * 4;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let n = Math.ceil((timeAt(0) - grid.offset) / bar); grid.offset + n * bar < timeAt(width); n++) {
      ctx.fillRect(xAt(grid.offset + n * bar), h - 5, 1, 5);
    }
    deck.hotCues.forEach((cue) => {
      if (!cue) return;
      ctx.fillStyle = cue.color;
      ctx.fillRect(xAt(cue.time) - 1, 0, 2, h);
    });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(width * PLAYHEAD - 1, 0, 2, h);
  });

  // Drag to move through the song, or click a spot to jump there
  const drag = useRef<{ x: number; moved: boolean } | null>(null);
  const secondsPerPixel = (canvas: HTMLCanvasElement) => {
    const live = audioEngine.getDeck(id);
    return (SECONDS_SHOWN * live.playbackRate * live.timeStretchRatio) / canvas.getBoundingClientRect().width;
  };
  const move = (seconds: number) => {
    if (audioEngine.getDeck(id)?.track) audioEngine.seek(id, audioEngine.getCurrentTime(id) + seconds);
  };

  return (
    <div className="wf-lane" style={{ '--dk': DECK_COLOR[id] } as React.CSSProperties}>
      <span className="wf-number">{DECK_NUMBER[id]}</span>
      <canvas
        id={`running-waveform-${id.toLowerCase()}`}
        ref={canvasRef}
        title="Drag or click to move through the song"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, moved: false };
        }}
        onPointerMove={(e) => {
          const from = drag.current;
          if (!from || Math.abs(e.clientX - from.x) < 3) return;
          move((from.x - e.clientX) * secondsPerPixel(e.currentTarget));
          drag.current = { x: e.clientX, moved: true };
        }}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved) {
            const r = e.currentTarget.getBoundingClientRect();
            move((e.clientX - r.left - r.width * PLAYHEAD) * secondsPerPixel(e.currentTarget));
          }
          drag.current = null;
        }}
        onPointerCancel={() => { drag.current = null; }}
      />
    </div>
  );
};

export const WaveformDisplay: React.FC<WaveformDisplayProps> = ({ decks, automix, isVisible = true, onToggleVisible }) => {
  const style = useWaveStyle();
  const current = WAVE_STYLES.findIndex(([name]) => name === style);
  const nextStyle = () => setWaveStyle(WAVE_STYLES[(current + 1) % WAVE_STYLES.length][0]);

  return (
  <div id="master-waveform-container" className={`wf ${isVisible ? '' : 'wf--hidden'}`}>
    {isVisible && decks.map((deck) => <Lane key={deck.deckId} deck={deck} />)}
    {isVisible && automix.activeTransition && (
      <div className="wf-banner">AUTOMIX: mixing, {Math.round((1 - automix.transitionProgress) * automix.transitionBeats)} beats left</div>
    )}
    <div className="wf-tools">
      <button id="btn-wave-style" className="dk-btn wf-toggle" onClick={nextStyle} title="Switch waveform look">
        <span>STYLE: {WAVE_STYLES[current][1].toUpperCase()}</span>
      </button>
    {onToggleVisible && (
      <button id={isVisible ? 'btn-toggle-waveforms-hide' : 'btn-toggle-waveforms-show'} className="dk-btn wf-toggle" onClick={onToggleVisible} title={isVisible ? 'Hide the top waveforms' : 'Show the top waveforms'}>
        {isVisible ? <EyeOff /> : <Eye />}
        <span>{isVisible ? 'HIDE' : 'SHOW WAVEFORMS'}</span>
      </button>
    )}
    </div>
  </div>
  );
};
