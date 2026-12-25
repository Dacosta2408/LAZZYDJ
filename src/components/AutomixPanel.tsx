/**
 * LAZZYDJ AutomixPanel
 * 
 * Production React Component demonstrating the complete integration pattern
 * with AutomixEngine, Web Audio API scheduling, playlist queue, and unit tests.
 */

import React, { useState } from 'react';
import { Play, Square, FastForward, XCircle, Shuffle, Trash2, Settings2, Pause, Library, Wand2, Sparkles, Save, ChevronUp, ChevronDown, X, ListMusic } from 'lucide-react';
import { SpectrumBars } from './SpectrumBars';
import { SpotifyPicker } from './SpotifyPicker';
import { SPOTIFY_ENABLED } from '../features';
import { SetLists } from './SetLists';
import { audioEngine } from '../audio/audioEngine';
import { ensureAudio } from '../audio/audioCache';
import { useAutomix } from '../hooks/useAutomix';
import { getSettings, Settings, updateSettings, useSettings } from '../utils/settings';
import { FX_LIST, FxName } from '../audio/fxRack';
import { scoreGenreCompatibility } from '../utils/genreAnalysis';
import { evaluateHarmonicMix } from '../audio/analyzer';
import { useStems } from '../utils/stems';
import { STEM_STYLE_LABEL, StemMixChoice } from '../audio/stemMix';
import { Track } from '../types';

interface AutomixPanelProps {
  availableTracks?: Track[];
  currentTrack?: Track | null;
  nextTrack?: Track | null;
  onReorder?: (queue: Track[]) => void;
  onClose?: () => void;
  onFullLibrary: () => void;
  paused: boolean;
  onPause: () => void;
  onResume: () => void;
  autoFx: FxName | null;
  className?: string;
}

const STEM_CHOICES: { value: StemMixChoice; label: string; hint: string }[] = [
  { value: 'OFF', label: 'OFF', hint: 'Mix whole songs' },
  { value: 'SMART', label: 'SMART', hint: 'Picks the best blend for each pair of songs from their tempo, key and vocals' },
  { value: 'VOCAL', label: 'VOCAL SWAP', hint: 'The old singer leaves before the new one starts' },
  { value: 'BEAT', label: 'BEAT SWAP', hint: 'New drums first, then bass, then melody and vocals' },
  { value: 'ACAPELLA', label: 'ACAPELLA OUT', hint: 'The old vocals ride over the new beat' },
];

// Remembered while the full library is open
let lastOrder: 'flow' | 'shuffle' | null = null;

export const AutomixPanel: React.FC<AutomixPanelProps> = ({
  availableTracks = [],
  currentTrack = null,
  nextTrack = null,
  onReorder,
  onClose,
  className = '',
  onFullLibrary,
  paused,
  onPause,
  onResume,
  autoFx,
}) => {
  const {
    state,
    config,
    queue,
    activeTransition,
    transitionProgress,
    lastError,
    startAutomix,
    stopAutomix,
    triggerTransition,
    abortTransition,
    updateConfig,
    enqueue,
    enqueueNext,
    removeFromQueue,
    clearQueue,
    shuffleQueue,
    clearError,
    engine,
  } = useAutomix();

  const [showConfig, setShowConfig] = useState(false);
  const [showSpotify, setShowSpotify] = useState(false);
  const [showSets, setShowSets] = useState(false);
  const { autoEffects } = useSettings();
  // Every mix choice is remembered for the next time the app is opened
  const change = (mix: Settings['automix']) => {
    updateConfig(mix);
    updateSettings({ automix: { ...getSettings().automix, ...mix } });
  };
  const stems = useStems();
  const stemNote = (id?: string) => {
    if (config.stemMix === 'OFF' || !id) return '';
    if (stems.saved[id]) return 'stems ready';
    if (stems.queue[0] === id) return stems.stage === 'download' ? 'downloading stem model' : stems.stage === 'separate' ? `preparing stems ${Math.round(stems.progress * 100)}%` : 'starting stems';
    return stems.queue.includes(id) ? 'stems waiting' : 'no stems yet';
  };
  const [order, setOrderState] = useState(lastOrder);
  const setOrder = (next: typeof lastOrder) => { lastOrder = next; setOrderState(next); };
  const running = state !== 'IDLE';
  const mixing = state === 'MIXING' && activeTransition;

  const move = (idx: number, delta: number) => {
    const updated = [...queue];
    const [item] = updated.splice(idx, 1);
    updated.splice(idx + delta, 0, item);
    engine.setQueue(updated);
    setOrder(null);
    onReorder?.(updated);
  };

  const playSet = (songs: Track[]) => {
    engine.loadSet(songs);
    setOrder(null);
    if (engine.isRunning()) return;
    // Read the first songs from disk before playback starts
    Promise.all(songs.slice(0, 2).map((t) => ensureAudio(t, audioEngine.getContext())))
      .then(() => startAutomix())
      .catch(() => window.alert('A song in this set list could not be opened.'));
  };

  return (
    <div id="automix-control-hub" className={`am ${className}`}>
      <div className="am-head">
        <h2>AUTOMIX</h2>
        <span className={`am-state ${mixing ? 'am-state--mix' : running ? 'am-state--on' : ''}`}>{state}</span>
        <div className="am-now">
          Now playing<b>{mixing ? activeTransition.outgoingTrack.title : running && currentTrack ? currentTrack.title : 'nothing yet'}</b>
          Up next<b>{mixing ? activeTransition.incomingTrack.title : (running ? nextTrack?.title : null) ?? queue[0]?.title ?? 'nothing queued'}</b>
        </div>
        <button id="btn-automix-library" onClick={onFullLibrary} className="dk-btn am-lib" title="Add or remove songs while the mix keeps playing"><Library />FULL LIBRARY</button>
        {SPOTIFY_ENABLED && <button id="btn-am-spotify" onClick={() => setShowSpotify(!showSpotify)} className={`dk-btn am-lib ${showSpotify ? 'dk-on' : ''}`} aria-expanded={showSpotify} title="Queue songs from your Spotify playlists"><ListMusic />SPOTIFY</button>}
        <button id="btn-am-sets" onClick={() => setShowSets(true)} className="dk-btn am-lib" title="Save this running order, or play a saved one"><Save />SET LISTS</button>
        {onClose && (
          <button onClick={onClose} className="dk-btn am-close" title="Back to the decks"><X /></button>
        )}
      </div>

      {showSets && <SetLists current={engine.getSet()} library={availableTracks} onPlay={playSet} onClose={() => setShowSets(false)} />}

      {showSpotify && (
        <SpotifyPicker tracks={availableTracks} queue={running ? [...queue, ...[currentTrack, nextTrack].filter((t): t is Track => !!t)] : queue} onAdd={(songs) => { enqueue(songs); setOrder(null); }} onClose={() => setShowSpotify(false)} onSetup={onFullLibrary} />
      )}

      {lastError && (
        <div className="am-error">
          <span><b>{lastError.code}</b> {lastError.message}</span>
          <button onClick={clearError} aria-label="Dismiss"><XCircle className="w-4 h-4" /></button>
        </div>
      )}

        <div className="am-stage">
          <SpectrumBars />
          {autoFx && <div className="am-fx">EFFECT: {FX_LIST.find((f) => f.name === autoFx)?.label}</div>}
          {mixing && (
            <div className="am-mixing">
              {activeTransition.stemStyle ? `${STEM_STYLE_LABEL[activeTransition.stemStyle].toUpperCase()}: ` : ''}MIXING INTO {activeTransition.incomingTrack.title}: {Math.max(0, Math.round((1 - transitionProgress) * activeTransition.duration))}s left
              <div><i style={{ width: `${Math.round(transitionProgress * 100)}%` }} /></div>
            </div>
          )}
        </div>

      <div className="am-controls">
      <div className="am-stems">
        <div className="am-group" role="group" aria-label="Stem mixing">
          <span>STEM MIXING</span>
          {STEM_CHOICES.map((c) => (
            <button key={c.value} type="button" data-stemmix={c.value} title={c.hint} aria-pressed={config.stemMix === c.value} onClick={() => change({ stemMix: c.value })} className={`dk-btn ${config.stemMix === c.value ? 'dk-on' : ''}`}>{c.label}</button>
          ))}
        </div>
        {config.stemMix !== 'OFF' && running && !mixing && !paused && (
          <p id="am-stem-status">This song: {stemNote(currentTrack?.id) || 'none'}. Next: {stemNote(nextTrack?.id) || 'none'}.</p>
        )}
      </div>
      {showConfig && (
        <div className="am-pop">
          <label>Fade shape
            <select value={config.crossfadeCurve} onChange={(e) => change({ crossfadeCurve: e.target.value as any })}>
              <option value="logarithmic">Even loudness (recommended)</option>
              <option value="linear">Straight</option>
              <option value="exponential">Sharp</option>
            </select>
          </label>
          <label><input type="checkbox" checked={config.syncTempo} onChange={(e) => change({ syncTempo: e.target.checked })} />Match tempo</label>
          <label><input type="checkbox" checked={config.preservePitch} onChange={(e) => change({ preservePitch: e.target.checked })} />Key lock</label>
          <label><input type="checkbox" checked={config.autoEqBassSwap} onChange={(e) => change({ autoEqBassSwap: e.target.checked })} />Swap bass halfway</label>
          <label><input type="checkbox" checked={config.harmonicMixing} onChange={(e) => change({ harmonicMixing: e.target.checked })} />Prefer matching keys</label>
          <label title={config.preservePitch ? 'Moves the next song up to two semitones when the keys clash' : 'Needs Key lock'} style={{ opacity: config.preservePitch ? 1 : 0.45 }}><input type="checkbox" disabled={!config.preservePitch} checked={config.preservePitch && config.autoKeyMatch} onChange={(e) => change({ autoKeyMatch: e.target.checked })} />Auto key match</label>
          <button id="btn-auto-effects" className={`dk-btn ${autoEffects ? 'dk-on' : ''}`} style={{ height: 30, padding: '0 12px' }} onClick={() => updateSettings({ autoEffects: !autoEffects })} aria-pressed={autoEffects} title="Adds a random effect during each Smooth, Mashup or Echo mix"><Wand2 />AUTO EFFECTS: {autoEffects ? 'ON' : 'OFF'}</button>
        </div>
      )}

      <div className="am-bar">
        {running ? (
          <button onClick={stopAutomix} className="dk-btn am-main am-halt"><Square />STOP AUTOMIX</button>
        ) : (
          <button onClick={startAutomix} disabled={queue.length === 0} className="dk-btn am-main am-start"><Play />START AUTOMIX</button>
        )}
        <button onClick={paused ? onResume : onPause} disabled={!running} className="dk-btn">{paused && running ? <><Play />RESUME</> : <><Pause />PAUSE</>}</button>
        {mixing ? (
          <button onClick={abortTransition} className="dk-btn am-main"><XCircle />CANCEL MIX</button>
        ) : (
          <button onClick={triggerTransition} disabled={!running} className="dk-btn am-main"><FastForward />MIX NOW</button>
        )}
        <div className="am-group" role="group" aria-label="Mix style">
          {(['SMOOTH', 'CUT', 'MASHUP', 'ECHO'] as const).map((m) => (
            <button key={m} onClick={() => change({ transitionMode: m })} className={`dk-btn ${config.transitionMode === m ? 'dk-on' : ''}`}>{m}</button>
          ))}
        </div>
        <div className="am-group" role="group" aria-label="Mix length">
          {[16, 32, 64].map((bars) => (
            <button key={bars} onClick={() => change({ phraseLengthBars: bars })} className={`dk-btn ${config.phraseLengthBars === bars ? 'dk-on' : ''}`}>{bars} BARS</button>
          ))}
        </div>
        <button onClick={() => enqueue(availableTracks)} disabled={availableTracks.length === 0} className="dk-btn" title="Put every song in the queue">ADD ALL</button>
        <button id="btn-am-flow" onClick={() => { engine.sortQueueByFlow(); onReorder?.(engine.getQueue()); setOrder('flow'); }} disabled={queue.length <= 1} aria-pressed={order === 'flow'} className={`dk-btn ${order === 'flow' ? 'dk-on' : ''}`} title="Order the queue by key and energy"><Sparkles />FLOW</button>
        <button id="btn-am-shuffle" onClick={() => { shuffleQueue(); setOrder('shuffle'); }} disabled={queue.length === 0} aria-pressed={order === 'shuffle'} className={`dk-btn ${order === 'shuffle' ? 'dk-on' : ''}`} title="Shuffle the queue"><Shuffle />SHUFFLE</button>
        <button onClick={() => { clearQueue(); setOrder(null); }} disabled={queue.length === 0} className="dk-btn" title="Empty the queue"><Trash2 />CLEAR</button>
        <button onClick={() => { setShowConfig(!showConfig); }} className={`dk-btn ${showConfig ? 'dk-on' : ''}`} title="Mix settings"><Settings2 />CONFIG</button>
      </div>
      </div>

        <div className="am-side">
          <h3>QUEUE ({queue.length})</h3>
          <div className="am-queue">
            {queue.length === 0 && (
              <div className="am-empty">The queue is empty.<br />Press ADD ALL, or +Auto on a song in the library.</div>
            )}
            {queue.map((track, idx) => {
              const harmonic = currentTrack && track.camelotKey ? evaluateHarmonicMix(currentTrack.camelotKey, track.camelotKey) : null;
              const genre = currentTrack && track.genre ? Math.round(scoreGenreCompatibility(currentTrack.genre, track.genre)) : null;
              return (
                <div key={`${track.id}-${idx}`} className="am-row">
                  <b>{idx + 1}</b>
                  <div className="am-row-title" title={[harmonic ? harmonic.description : '', genre !== null ? `Genre match ${genre}%` : ''].filter(Boolean).join('. ')}>
                    <strong>{track.title}</strong>
                    <span>{track.artist} · {track.bpm.toFixed(0)} BPM{track.camelotKey ? ` · ${track.camelotKey}` : ''}{harmonic && harmonic.status !== 'CLASH' ? ' · keys match' : ''}{stemNote(track.id) ? ` · ${stemNote(track.id)}` : ''}</span>
                  </div>
                  <button className="dk-btn" onClick={() => move(idx, -1)} disabled={idx === 0} title="Move up"><ChevronUp /></button>
                  <button className="dk-btn" onClick={() => move(idx, 1)} disabled={idx === queue.length - 1} title="Move down"><ChevronDown /></button>
                  <button className="dk-btn" onClick={() => { enqueueNext(track); setOrder(null); }} disabled={idx === 0} title="Play next"><FastForward /></button>
                  <button className="dk-btn" onClick={() => removeFromQueue(track.id)} title="Remove from queue"><Trash2 /></button>
                </div>
              );
            })}
          </div>
        </div>

    </div>
  );
};
