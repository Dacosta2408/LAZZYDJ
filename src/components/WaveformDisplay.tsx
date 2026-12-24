import React, { useRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import { gridFor } from '../audio/beatGrid';
import { AutoMixConfig, DeckState } from '../types';
import { DECK_COLOR, DECK_NUMBER, peakBetween, peaksFor, rainbow, useAnimatedCanvas } from './waveform';

interface WaveformDisplayProps {
  decks: DeckState[];
  automix: AutoMixConfig;
  isVisible?: boolean;
  onToggleVisible?: () => void;
}

const SECONDS_SHOWN = 12;

const Lane: React.FC<{ deck: DeckState; height: number }> = ({ deck, height }) => {
  const id = deck.deckId;
  const canvasRef = useAnimatedCanvas((ctx, width, h) => {
    const live = audioEngine.getDeck(id);
    const track = live?.track;
    if (!track?.audioBuffer) return;
    const now = audioEngine.getCurrentTime(id);
    const rate = live.playbackRate * live.timeStretchRatio;
    const perSecond = width / SECONDS_SHOWN;
    const peaks = peaksFor(track.audioBuffer);
    const timeAt = (x: number) => now + ((x - width / 2) / perSecond) * rate;
    const xAt = (t: number) => width / 2 + ((t - now) / rate) * perSecond;

    if (live.loop) {
      ctx.fillStyle = 'rgba(74, 222, 128, 0.2)';
      ctx.fillRect(xAt(live.loop.start), 0, xAt(live.loop.end) - xAt(live.loop.start), h);
    }
    ctx.fillStyle = rainbow(ctx, 0, 0, width, 0);
    for (let x = 0; x < width; x += 4) {
      const amp = peakBetween(peaks, timeAt(x), timeAt(x + 4));
      if (!amp) continue;
      const bar = Math.max(2, amp * (h - 4));
      ctx.fillRect(x, (h - bar) / 2, 3, bar);
    }
    const grid = gridFor(track);
    const beat = 60 / grid.bpm;
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (let n = Math.ceil((timeAt(0) - grid.offset) / beat); grid.offset + n * beat < timeAt(width); n++) {
      const x = xAt(grid.offset + n * beat);
      ctx.fillRect(x, 0, 1, n % 4 === 0 ? 7 : 3);
    }
    deck.hotCues.forEach((cue) => {
      if (!cue) return;
      ctx.fillStyle = cue.color;
      ctx.fillRect(xAt(cue.time) - 1, 0, 2, h);
    });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(width / 2 - 1, 0, 2, h);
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
    <div className="wf-lane" style={{ height, '--dk': DECK_COLOR[id] } as React.CSSProperties}>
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
            move((e.clientX - r.left - r.width / 2) * secondsPerPixel(e.currentTarget));
          }
          drag.current = null;
        }}
        onPointerCancel={() => { drag.current = null; }}
      />
    </div>
  );
};

export const WaveformDisplay: React.FC<WaveformDisplayProps> = ({ decks, automix, isVisible = true, onToggleVisible }) => (
  <div id="master-waveform-container" className={`wf ${isVisible ? '' : 'wf--hidden'}`}>
    {isVisible && decks.map((deck) => <Lane key={deck.deckId} deck={deck} height={decks.length > 2 ? 24 : 34} />)}
    {isVisible && automix.activeTransition && (
      <div className="wf-banner">AUTOMIX: mixing, {Math.round((1 - automix.transitionProgress) * automix.transitionBeats)} beats left</div>
    )}
    {onToggleVisible && (
      <button id={isVisible ? 'btn-toggle-waveforms-hide' : 'btn-toggle-waveforms-show'} className="dk-btn wf-toggle" onClick={onToggleVisible} title={isVisible ? 'Hide the top waveforms' : 'Show the top waveforms'}>
        {isVisible ? <EyeOff /> : <Eye />}
        <span>{isVisible ? 'HIDE' : 'SHOW WAVEFORMS'}</span>
      </button>
    )}
  </div>
);
