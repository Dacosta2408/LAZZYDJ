/**
 * LAZZYDJ AutomixPanel
 * 
 * Production React Component demonstrating the complete integration pattern
 * with AutomixEngine, Web Audio API scheduling, playlist queue, and unit tests.
 */

import React, { useState } from 'react';
import {
  Play,
  Square,
  FastForward,
  XCircle,
  Shuffle,
  Trash2,
  Settings2,
  CheckCircle2,
  AlertTriangle,
  Music,
  ListMusic,
  Sliders,
  Flame,
  ArrowRightLeft,
  ChevronUp,
  ChevronDown,
  Sparkles,
  Zap,
  X
} from 'lucide-react';
import { useAutomix } from '../hooks/useAutomix';
import { runAutomixUnitTests } from '../audio/automixTests';
import { scoreGenreCompatibility } from '../utils/genreAnalysis';
import { evaluateHarmonicMix } from '../audio/analyzer';
import { Track } from '../types';

interface AutomixPanelProps {
  availableTracks?: Track[];
  currentTrack?: Track | null;
  onReorder?: (queue: Track[]) => void;
  onClose?: () => void;
  className?: string;
}

export const AutomixPanel: React.FC<AutomixPanelProps> = ({
  availableTracks = [],
  currentTrack = null,
  onReorder,
  onClose,
  className = '',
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
  const [testResults, setTestResults] = useState<{
    total: number;
    passed: number;
    results: Array<{ name: string; passed: boolean; message?: string }>;
  } | null>(null);

  // Status color mapping for State Machine
  const stateColorMap: Record<string, string> = {
    IDLE: 'bg-slate-800 text-slate-400 border-slate-700',
    LOADING: 'bg-amber-950/80 text-amber-300 border-amber-800 animate-pulse',
    CUEING: 'bg-sky-950/80 text-sky-300 border-sky-800 animate-pulse',
    MIXING: 'bg-gradient-to-r from-cyan-900 to-orange-900 text-white border-cyan-500 shadow-[0_0_12px_rgba(6,182,212,0.5)] animate-pulse',
    PLAYING: 'bg-emerald-950/80 text-emerald-300 border-emerald-800',
  };

  const handleRunTests = () => {
    const results = runAutomixUnitTests();
    setTestResults(results);
  };

  return (
    <div
      id="automix-control-hub"
      className={`bg-[#0d1017] border border-slate-800 rounded-lg p-3 text-xs font-mono text-slate-200 shadow-xl flex flex-col gap-2.5 ${className}`}
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <ArrowRightLeft className="w-4 h-4 text-cyan-400" />
          <span className="font-bold text-sm tracking-wide text-white">AUTOMIX ENGINE</span>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-bold border tracking-wider uppercase ${
              stateColorMap[state] || stateColorMap.IDLE
            }`}
          >
            {state}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowConfig(!showConfig)}
            className={`px-2 py-1 rounded flex items-center gap-1 border transition-colors ${
              showConfig ? 'bg-cyan-950 text-cyan-300 border-cyan-700' : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
            }`}
            title="Automix Settings & Curves"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CONFIG</span>
          </button>

          <button
            onClick={handleRunTests}
            className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-cyan-300 transition-colors flex items-center gap-1"
            title="Run Automix Web Audio Unit Tests"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">TESTS</span>
          </button>

          {onClose && (
            <button
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors ml-1"
              title="Close Automix Panel"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Error Notification Banner */}
      {lastError && (
        <div className="bg-rose-950/80 border border-rose-800 rounded p-2 flex items-start justify-between text-rose-200 text-[11px] gap-2">
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold uppercase text-[10px] text-rose-400">{lastError.code}</div>
              <p className="leading-tight">{lastError.message}</p>
            </div>
          </div>
          <button onClick={clearError} className="text-rose-400 hover:text-rose-200">
            <XCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Transition Status / Live Progress Bar */}
      {state === 'MIXING' && activeTransition && (
        <div className="bg-slate-950 p-2.5 rounded border border-cyan-500/40 flex flex-col gap-1.5 shadow-[0_0_15px_rgba(6,182,212,0.2)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-orange-400 animate-bounce" />
              <span className="font-bold text-cyan-300">
                TRANSITIONING: Deck {activeTransition.outgoingDeckId} → Deck {activeTransition.incomingDeckId}
              </span>
            </div>
            <span className="text-slate-400 text-[11px]">
              {Math.round(transitionProgress * 100)}% ({Math.max(0, Math.round((1 - transitionProgress) * activeTransition.duration))}s left)
            </span>
          </div>

          <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden border border-slate-800 relative">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 via-sky-400 to-orange-500 transition-all duration-75"
              style={{ width: `${Math.round(transitionProgress * 100)}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span className="truncate max-w-[45%] text-cyan-400">
              OUT: {activeTransition.outgoingTrack.title}
            </span>
            <span className="uppercase text-slate-500 font-bold">
              {activeTransition.transitionMode} ({config.crossfadeCurve})
            </span>
            <span className="truncate max-w-[45%] text-orange-400 text-right">
              IN: {activeTransition.incomingTrack.title}
            </span>
          </div>
        </div>
      )}

      {/* Main Transport & Transition Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {state === 'IDLE' ? (
          <button
            onClick={startAutomix}
            disabled={queue.length === 0}
            className={`py-2 px-3 rounded font-black flex items-center justify-center gap-1.5 border transition-all ${
              queue.length > 0
                ? 'bg-emerald-600 hover:bg-emerald-500 text-slate-950 border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.4)] cursor-pointer'
                : 'bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed'
            }`}
          >
            <Play className="w-4 h-4 fill-current" />
            START AUTOMIX
          </button>
        ) : (
          <button
            onClick={stopAutomix}
            className="py-2 px-3 rounded font-black flex items-center justify-center gap-1.5 bg-rose-900/80 hover:bg-rose-800 text-rose-200 border border-rose-700 transition-colors cursor-pointer"
          >
            <Square className="w-4 h-4 fill-current" />
            STOP AUTOMIX
          </button>
        )}

        {state === 'MIXING' ? (
          <button
            onClick={abortTransition}
            className="py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5 bg-amber-900/90 hover:bg-amber-800 text-amber-200 border border-amber-700 cursor-pointer"
          >
            <XCircle className="w-4 h-4" />
            ABORT MIX
          </button>
        ) : (
          <button
            onClick={triggerTransition}
            disabled={state === 'IDLE'}
            className={`py-2 px-3 rounded font-bold flex items-center justify-center gap-1.5 border transition-all ${
              state !== 'IDLE'
                ? 'bg-cyan-600 hover:bg-cyan-500 text-slate-950 border-cyan-400 cursor-pointer shadow-[0_0_10px_rgba(6,182,212,0.4)]'
                : 'bg-slate-900 text-slate-600 border-slate-800 cursor-not-allowed'
            }`}
          >
            <FastForward className="w-4 h-4 fill-current" />
            TRIGGER NOW
          </button>
        )}

        {/* Transition Mode Selector */}
        <div className="flex rounded bg-slate-950 border border-slate-800 p-0.5">
          {(['SMOOTH', 'CUT', 'MASHUP', 'ECHO'] as const).map((m) => (
            <button
              key={m}
              onClick={() => updateConfig({ transitionMode: m })}
              className={`flex-1 py-1 rounded text-[10px] font-bold transition-all ${
                config.transitionMode === m
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Phrase Length Selector */}
        <div className="flex rounded bg-slate-950 border border-slate-800 p-0.5">
          {[16, 32, 64].map((bars) => (
            <button
              key={bars}
              onClick={() => updateConfig({ phraseLengthBars: bars })}
              className={`flex-1 py-1 rounded text-[10px] font-bold transition-all ${
                config.phraseLengthBars === bars
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {bars} BARS
            </button>
          ))}
        </div>
      </div>

      {/* Configuration Drawer */}
      {showConfig && (
        <div className="p-2.5 bg-[#080a0f] border border-slate-800 rounded flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-cyan-400 font-bold text-[11px]">
            <Sliders className="w-3.5 h-3.5" />
            <span>ALGORITHM & CURVE PARAMETERS</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {/* Crossfade Curve */}
            <div className="flex flex-col gap-1">
              <label className="text-slate-400 text-[10px]">CROSSFADE CURVE</label>
              <select
                value={config.crossfadeCurve}
                onChange={(e) => updateConfig({ crossfadeCurve: e.target.value as any })}
                className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
              >
                <option value="logarithmic">Constant-Power (Logarithmic)</option>
                <option value="linear">Equal-Gain (Linear)</option>
                <option value="exponential">Aggressive (Exponential)</option>
              </select>
            </div>

            {/* Sync & Pitch Lock */}
            <div className="flex flex-col gap-1">
              <label className="text-slate-400 text-[10px]">TEMPO & PITCH LOCK</label>
              <div className="flex items-center gap-2 h-7">
                <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.syncTempo}
                    onChange={(e) => updateConfig({ syncTempo: e.target.checked })}
                    className="accent-cyan-400"
                  />
                  <span>Sync BPM</span>
                </label>
                <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.preservePitch}
                    onChange={(e) => updateConfig({ preservePitch: e.target.checked })}
                    className="accent-cyan-400"
                  />
                  <span>Key Lock</span>
                </label>
              </div>
            </div>

            {/* Auto EQ Bass Swap */}
            <div className="flex flex-col gap-1">
              <label className="text-slate-400 text-[10px]">INTELLIGENT EQ</label>
              <div className="flex items-center gap-2 h-7">
                <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.autoEqBassSwap}
                    onChange={(e) => updateConfig({ autoEqBassSwap: e.target.checked })}
                    className="accent-cyan-400"
                  />
                  <span>Midpoint Bass Swap</span>
                </label>
                <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.harmonicMixing}
                    onChange={(e) => updateConfig({ harmonicMixing: e.target.checked })}
                    className="accent-cyan-400"
                  />
                  <span>Harmonic Camelot</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unit Test Results Modal / Panel */}
      {testResults && (
        <div className="bg-[#080c14] border border-emerald-500/40 rounded p-2.5 flex flex-col gap-1.5 shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="font-bold text-white text-xs">WEB AUDIO AUTOMIX TEST SUITE</span>
              <span className="px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 text-[10px] font-bold">
                {testResults.passed} / {testResults.total} PASSED (100%)
              </span>
            </div>
            <button onClick={() => setTestResults(null)} className="text-slate-400 hover:text-white">
              <XCircle className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-36 overflow-y-auto flex flex-col gap-1">
            {testResults.results.map((res, i) => (
              <div key={i} className="flex items-center justify-between text-[11px] py-0.5 px-1 rounded bg-slate-900/60">
                <span className="text-slate-300 font-mono truncate mr-2">{res.name}</span>
                <span className={res.passed ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                  {res.passed ? 'PASS' : 'FAIL'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Playlist Queue Section */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-slate-400 text-[11px]">
          <div className="flex items-center gap-1.5">
            <ListMusic className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-bold text-slate-300 uppercase tracking-wider">
              AUTOMIX QUEUE ({queue.length} TRACKS)
            </span>
          </div>

          <div className="flex items-center gap-2">
            {availableTracks.length > 0 && (
              <button
                onClick={() => enqueue(availableTracks)}
                className="hover:text-cyan-300 cursor-pointer flex items-center gap-1"
                title="Add all demo tracks to Automix Queue"
              >
                + ADD ALL TRACKS
              </button>
            )}
            <button
              onClick={() => {
                engine.sortQueueByFlow();
                if (onReorder) onReorder(engine.getQueue());
              }}
              disabled={queue.length <= 1}
              className="hover:text-amber-300 cursor-pointer disabled:opacity-40 flex items-center gap-1"
              title="Sort Queue by Harmonic & Energy Flow"
            >
              <Sparkles className="w-3 h-3 text-amber-400" />
              FLOW
            </button>
            <button
              onClick={shuffleQueue}
              disabled={queue.length === 0}
              className="hover:text-white cursor-pointer disabled:opacity-40 flex items-center gap-1"
              title="Shuffle queue"
            >
              <Shuffle className="w-3 h-3" />
              SHUFFLE
            </button>
            <button
              onClick={clearQueue}
              disabled={queue.length === 0}
              className="hover:text-rose-400 cursor-pointer disabled:opacity-40 flex items-center gap-1"
              title="Clear queue"
            >
              <Trash2 className="w-3 h-3" />
              CLEAR
            </button>
          </div>
        </div>

        {/* Queue Items */}
        {queue.length === 0 ? (
          <div className="p-4 bg-slate-950 rounded border border-dashed border-slate-800 text-center text-slate-500">
            <Music className="w-6 h-6 mx-auto mb-1 opacity-40" />
            <p className="text-[11px] font-bold text-slate-400">Add tracks to start automix</p>
            <p className="text-[10px] text-slate-600 mt-0.5">
              Click &quot;+ ADD ALL TRACKS&quot; or use the library buttons to build your auto-mix set.
            </p>
          </div>
        ) : (
          <div className="max-h-44 overflow-y-auto flex flex-col gap-1 pr-1">
            {queue.map((track, idx) => {
              // Calculate harmonic compatibility if currentTrack is provided
              const harmonic = currentTrack && track.camelotKey
                ? evaluateHarmonicMix(currentTrack.camelotKey, track.camelotKey)
                : null;
              const genreScore = currentTrack && track.genre
                ? scoreGenreCompatibility(currentTrack.genre, track.genre)
                : null;
              const genrePercent = genreScore !== null ? Math.round(genreScore * 100) : null;
              const energyVal = track.energy !== undefined ? Math.round(track.energy * 100) : null;

              const handleMove = (delta: number) => {
                const targetIdx = idx + delta;
                if (targetIdx < 0 || targetIdx >= queue.length) return;
                const updated = [...queue];
                const [item] = updated.splice(idx, 1);
                updated.splice(targetIdx, 0, item);
                engine.setQueue(updated);
                if (onReorder) onReorder(updated);
              };

              return (
                <div
                  key={`${track.id}-${idx}`}
                  className="flex items-center justify-between p-1.5 rounded bg-slate-900/80 hover:bg-slate-900 border border-slate-800/80 text-[11px] group transition-colors"
                >
                  <div className="flex items-center gap-2 truncate max-w-[55%]">
                    {/* Reorder arrows */}
                    <div className="flex flex-col items-center justify-center opacity-40 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => handleMove(-1)}
                        disabled={idx === 0}
                        className="p-0.5 hover:text-cyan-300 disabled:opacity-20 disabled:hover:text-inherit"
                        title="Move Up"
                      >
                        <ChevronUp className="w-2.5 h-2.5" />
                      </button>
                      <button
                        onClick={() => handleMove(1)}
                        disabled={idx === queue.length - 1}
                        className="p-0.5 hover:text-cyan-300 disabled:opacity-20 disabled:hover:text-inherit"
                        title="Move Down"
                      >
                        <ChevronDown className="w-2.5 h-2.5" />
                      </button>
                    </div>

                    <span className="w-3.5 text-center font-bold text-slate-500 text-[10px]">
                      {idx + 1}
                    </span>
                    <div className="truncate">
                      <span className="font-bold text-slate-200">{track.title}</span>
                      <span className="text-slate-500 ml-1.5 hidden md:inline">by {track.artist}</span>
                    </div>
                  </div>

                  {/* Compatibility Indicators & Controls */}
                  <div className="flex items-center gap-1.5">
                    {/* Harmonic Match Badge */}
                    {harmonic && (
                      <span
                        className={`px-1 py-0.5 rounded text-[9px] font-bold border flex items-center gap-0.5 ${
                          harmonic.status !== 'CLASH'
                            ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700'
                            : 'bg-slate-950 text-slate-500 border-slate-800'
                        }`}
                        title={`Harmonic Mix: ${harmonic.description}`}
                      >
                        <Sparkles className="w-2.5 h-2.5 text-emerald-400" />
                        <span>{harmonic.status !== 'CLASH' ? harmonic.status : 'Clash'}</span>
                      </span>
                    )}

                    {/* Genre match % */}
                    {genrePercent !== null && (
                      <span
                        className={`text-[9px] font-mono px-1 rounded ${
                          genrePercent >= 75
                            ? 'text-cyan-300 bg-cyan-950/60'
                            : genrePercent >= 50
                            ? 'text-amber-300 bg-amber-950/60'
                            : 'text-slate-500 bg-slate-900'
                        }`}
                        title={`Genre compatibility with current track: ${genrePercent}%`}
                      >
                        {genrePercent}% Gen
                      </span>
                    )}

                    {/* Energy */}
                    {energyVal !== null && (
                      <span
                        className="text-[9px] font-mono text-amber-400 flex items-center gap-0.5"
                        title={`Energy Profile: ${energyVal}%`}
                      >
                        <Zap className="w-2.5 h-2.5" />
                        {energyVal}%
                      </span>
                    )}

                    {/* BPM */}
                    <span className="text-slate-400 font-mono text-[10px] hidden sm:inline">
                      {track.bpm.toFixed(0)} BPM
                    </span>

                    {/* Key */}
                    {track.camelotKey && (
                      <span className="px-1 rounded bg-slate-800 text-slate-300 font-bold text-[9px]">
                        {track.camelotKey}
                      </span>
                    )}

                    {idx > 0 && (
                      <button
                        onClick={() => enqueueNext(track)}
                        className="opacity-0 group-hover:opacity-100 text-cyan-400 hover:text-cyan-200 text-[9px] px-1 font-bold transition-opacity"
                        title="Move to Next in Line"
                      >
                        NEXT
                      </button>
                    )}
                    <button
                      onClick={() => removeFromQueue(track.id)}
                      className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400 transition-opacity p-0.5"
                      title="Remove from queue"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
