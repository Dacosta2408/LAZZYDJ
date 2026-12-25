import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AlertTriangle, X, Radio, Layers, Volume2, Square, Disc3 } from 'lucide-react';
import { DeckState, Track, Playlist, AutoMixConfig, AudioEngineStats, WorkspaceMode } from './types';
import { audioEngine } from './audio/audioEngine';
import { fileSignature, loadStoredTracks, saveStoredTrack, updateStoredTrack, removeStoredTrack } from './utils/libraryStore';
import { canLoadAudio, ensureAudio, forgetAudio, holdAudio, markStored } from './audio/audioCache';
import { ImportItem, TRACK_DRAG_TYPE, isAudioFile, itemsFromDrop, toImportItems } from './utils/importFiles';
import { FitPane } from './components/FitPane';
import { shortcutBlocked } from './utils/shortcuts';
import { TitleBar } from './components/TitleBar';
import { WaveformDisplay } from './components/WaveformDisplay';
import { Deck } from './components/Deck';
import { CenterConsole } from './components/CenterConsole';
import { DECK_COLOR, DeckId } from './components/waveform';
import { loadCues, makeHotCue, saveCues } from './utils/cueStore';
import { beatPhase, gridFor } from './audio/beatGrid';
import { LibraryManager } from './components/LibraryManager';
import { isFolder, isInside } from './components/library/CrateTree';
import { keepStems, prepareStems, removeStems, stemAction, STEMS_CRATE, unqueueStems } from './utils/stems';
import { MiniTransitionMode, MiniAutomixState } from './components/MiniController';
import { generateSmartRandomQueue } from './utils/smartAutomixQueue';
import { useAutomix } from './hooks/useAutomix';
import { allEffectsOff, toggleEffect } from './audio/fxControls';
import type { FxName } from './audio/fxRack';
import { useMidiController } from './hooks/useMidiController';
import { SettingsModal, SettingsPage } from './components/SettingsModal';
import { QuickStart } from './components/QuickStart';
import { matchesSmart } from './utils/smartCrate';
import { Backup, makeBackup, readBackup } from './utils/backup';
import { Settings, getSettings, updateSettings, useSettings } from './utils/settings';
import { AutomixPanel } from './components/AutomixPanel';
import { useAutoEffects } from './hooks/useAutoEffects';
import { LibraryDeckStrip } from './components/LibraryDeckStrip';
import { useWorkspaceSplitter, WorkspaceResizeHandle } from './components/WorkspaceSplitter';

function createInitialDeckState(deckId: 'A' | 'B' | 'C' | 'D', key: string, camelotKey: string): DeckState {
  return {
    deckId,
    track: null,
    isPlaying: false,
    currentTime: 0,
    duration: 64,
    bpm: 126,
    originalBpm: 126,
    tempoPitch: 0,
    key,
    camelotKey,
    originalKey: key,
    keyLock: true,
    syncActive: false,
    volume: 1.0,
    gain: 1.0,
    eqHigh: 0,
    eqMid: 0,
    eqLow: 0,
    filter: 0,
    loopActive: false,
    loopLength: 4,
    loopStart: 0,
    loopEnd: 0,
    hotCues: [null, null, null, null],
    cuePoint: 0,
    stems: {
      drums: 1.0,
      bass: 1.0,
      vocals: 1.0,
      drumsMute: false,
      bassMute: false,
      vocalsMute: false,
      drumsSolo: false,
      bassSolo: false,
      vocalsSolo: false,
    },
    vuMeter: { left: 0, right: 0 },
  };
}

// Everything that belongs to one song, so nothing carries over to the next one
function songFields(track: Track) {
  return {
    track,
    duration: track.duration,
    bpm: track.bpm,
    originalBpm: track.bpm,
    tempoPitch: 0,
    key: track.key,
    camelotKey: track.camelotKey,
    originalKey: track.key,
    loopActive: false,
    loopStart: 0,
    loopEnd: 0,
    syncActive: false,
    ...loadCues(track.id),
  };
}

// Keeps what is on screen in step with what the audio engine is really doing
function mirrorDeck(prev: DeckState, deckId: DeckId, currentTime: number, vuMeter: { left: number; right: number }): DeckState {
  const live = audioEngine.getDeck(deckId);
  if (!live) return prev;
  const track = live.track;
  if (!track) return { ...prev, currentTime, vuMeter, isPlaying: false };
  const base = prev.track?.id === track.id ? prev : { ...prev, ...songFields(track) };
  const rate = live.playbackRate * live.timeStretchRatio;
  return {
    ...base,
    currentTime,
    vuMeter,
    isPlaying: live.isPlaying,
    bpm: track.bpm * rate,
    tempoPitch: (rate - 1) * 100,
    loopActive: !!live.loop,
    loopStart: live.loop?.start ?? 0,
    loopEnd: live.loop?.end ?? 0,
  };
}

export default function App() {
  const [isEngineReady, setIsEngineReady] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.9);
  const [crossfader, setCrossfader] = useState(0); // -1 (A/C) to +1 (B/D)

  // Audio latency stats
  const [latencyStats, setLatencyStats] = useState<AudioEngineStats>({
    sampleRate: 44100,
    bufferSize: 128,
    latencyMs: 7.2,
    outputLatencyMs: 4.0,
    state: 'running',
    isElectronMode: true,
  });

  // Master Track Repository
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  // Smart crates are filled from their rules every time the library changes
  const shownPlaylists = useMemo(
    () => {
      const filled = playlists.map((p) => (p.smartCriteria ? { ...p, tracks: tracks.filter((t) => matchesSmart(t, p.smartCriteria!)) } : p));
      // A folder shows every song in the crates inside it
      return filled.map((p) => (isFolder(p)
        ? { ...p, tracks: [...new Set(filled.filter((c) => !isFolder(c) && isInside(filled, c.parentId, p.id)).flatMap((c) => c.tracks))] }
        : p));
    },
    [playlists, tracks]
  );
  const [activePlaylistId, setActivePlaylistId] = useState('pl-all');
  const settings = useSettings();
  const isWaveformVisible = settings.showWaveforms;
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  // Workspace Mode (2 Deck, 4 Deck, Automix)
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('two-deck');
  const [automixNotice, setAutomixNotice] = useState<string | null>(null);
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);
  const knownFilesRef = useRef(new Map<string, Track>());
  const restoreRef = useRef<Promise<void> | null>(null);
  const [libraryReady, setLibraryReady] = useState(false);
  const deckRequestRef = useRef<Record<string, number>>({});
  const [droppedLoad, setDroppedLoad] = useState<{ deckId: 'A' | 'B' | 'C' | 'D'; track: Track; n: number } | null>(null);
  const [settingsPage, setSettingsPage] = useState<SettingsPage>('sound');

  // Master Stereo Output VU & Clipping Meter
  const [masterVu, setMasterVu] = useState<{ left: number; right: number; isClipping: boolean }>({
    left: 0,
    right: 0,
    isClipping: false,
  });

  // Crossfader Assignment for 4 Decks
  const [crossfaderAssign, setCrossfaderAssign] = useState<{
    A: 'A' | 'B' | 'THRU';
    B: 'A' | 'B' | 'THRU';
    C: 'A' | 'B' | 'THRU';
    D: 'A' | 'B' | 'THRU';
  }>({
    A: 'A',
    B: 'B',
    C: 'A',
    D: 'B',
  });

  // Automix Engine integration hook
  const automixHook = useAutomix();
  const autoFx = useAutoEffects(automixHook.engine, useSettings().autoEffects);

  // 4 Decks State (Deck A, B, C, D)
  const [deckA, setDeckA] = useState<DeckState>(() => createInitialDeckState('A', 'Am', '8A'));
  const [deckB, setDeckB] = useState<DeckState>(() => createInitialDeckState('B', 'C', '8B'));
  const [deckC, setDeckC] = useState<DeckState>(() => createInitialDeckState('C', 'Em', '9A'));
  const [deckD, setDeckD] = useState<DeckState>(() => createInitialDeckState('D', 'G', '9B'));

  // Automix Configuration
  const [automix, setAutomix] = useState<AutoMixConfig>({
    enabled: true,
    mode: 'both',
    transitionStyle: 'smooth_blend',
    transitionBeats: 16,
    autoSyncTempo: true,
    autoSyncKey: true,
    activeTransition: false,
    transitionProgress: 0,
    statusText: 'Engine Ready',
    targetDeck: 'B',
  });

  // Library view size state
  const [isLibraryMaximized, setIsLibraryMaximized] = useState(false);

  // Helper to set state by deckId polymorphically
  const setDeckState = useCallback((deckId: 'A' | 'B' | 'C' | 'D', updater: (prev: DeckState) => DeckState) => {
    switch (deckId) {
      case 'A': setDeckA(updater); break;
      case 'B': setDeckB(updater); break;
      case 'C': setDeckC(updater); break;
      case 'D': setDeckD(updater); break;
    }
  }, []);

  const getDeckState = useCallback((deckId: 'A' | 'B' | 'C' | 'D') => {
    switch (deckId) {
      case 'A': return deckA;
      case 'B': return deckB;
      case 'C': return deckC;
      case 'D': return deckD;
    }
  }, [deckA, deckB, deckC, deckD]);

  // Initialize the engine. The library holds only the songs the user adds.
  useEffect(() => {
    audioEngine.init();
    setPlaylists([
      { id: 'pl-all', name: 'All Audio', tracks: [], iconType: 'all' },
      { id: 'pl-smart-house', name: 'House & Electro (124-128)', tracks: [], iconType: 'smart', isCustom: true, smartCriteria: { bpmEnabled: true, minBpm: 124, maxBpm: 128 } },
      { id: 'pl-smart-melodic', name: 'Camelot Keys (8A / 8B)', tracks: [], iconType: 'smart', isCustom: true, smartCriteria: { keyEnabled: true, camelotKeys: ['8A', '8B'] } },
      { id: 'pl-local', name: 'Hard Drive Imported', tracks: [], color: '#f59e0b', isCustom: true },
    ]);

    const lat = audioEngine.getLatencyInfo();
    setLatencyStats({
      sampleRate: lat.sampleRate,
      bufferSize: lat.bufferSize,
      latencyMs: lat.latencyMs,
      outputLatencyMs: 4.2,
      state: lat.state,
      isElectronMode: true,
    });

    setIsEngineReady(true);
  }, []);

  // Sync master volume
  useEffect(() => {
    audioEngine.setMasterVolume(masterVolume);
  }, [masterVolume]);

  // Sync crossfader
  useEffect(() => {
    audioEngine.updateCrossfader(crossfader);
  }, [crossfader]);

  // Handle Crossfader Assign Change for 4 Decks
  const handleCrossfaderAssignChange = useCallback((deckId: 'A' | 'B' | 'C' | 'D', assign: 'A' | 'B' | 'THRU') => {
    setCrossfaderAssign((prev) => ({ ...prev, [deckId]: assign }));
    audioEngine.setCrossfaderAssignment(deckId, assign);
  }, []);

  // Real-time animation loop: updates current playback times and VU meters for all 4 decks
  useEffect(() => {
    let animId: number;

    const tick = () => {
      for (const id of ['A', 'B', 'C', 'D'] as const) {
        const time = audioEngine.getCurrentTime(id);
        const vu = audioEngine.getDeckVu(id);
        setDeckState(id, (prev) => mirrorDeck(prev, id, time, vu));
      }

      // Master Stereo Output VU & Clipping Meter
      const masterMeter = audioEngine.getMasterVu();
      setMasterVu(masterMeter);

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, []);

  // Deck Controls Handlers (A, B, C, D)
  const handlePlayPause = useCallback((deckId: 'A' | 'B' | 'C' | 'D') => {
    const deck = getDeckState(deckId);

    if (deck.isPlaying) {
      audioEngine.pause(deckId);
      setDeckState(deckId, (d) => ({ ...d, isPlaying: false }));
    } else {
      audioEngine.play(deckId);
      setDeckState(deckId, (d) => ({ ...d, isPlaying: true }));
    }
  }, [getDeckState, setDeckState]);

  // Stopped: CUE saves the spot. Playing: CUE stops and returns to it.
  const handleCue = useCallback((deckId: DeckId) => {
    const deck = getDeckState(deckId);
    const live = audioEngine.getDeck(deckId);
    if (!live.track) return;
    if (live.isPlaying) {
      audioEngine.pause(deckId);
      audioEngine.seek(deckId, deck.cuePoint);
      return;
    }
    const time = audioEngine.getCurrentTime(deckId);
    saveCues(live.track.id, { cue: time, hot: deck.hotCues.map((c) => c?.time ?? null) });
    setDeckState(deckId, (d) => ({ ...d, cuePoint: time }));
  }, [getDeckState, setDeckState]);

  // Match the tempo of the other deck, then line the beats up
  const syncMaster = useCallback((deckId: DeckId) => {
    const order: Record<DeckId, DeckId[]> = { A: ['B', 'C', 'D'], B: ['A', 'D', 'C'], C: ['A', 'B', 'D'], D: ['B', 'A', 'C'] };
    const loaded = order[deckId].filter((id) => audioEngine.getDeck(id)?.track);
    return loaded.find((id) => audioEngine.getDeck(id).isPlaying) ?? loaded[0];
  }, []);

  // Set the tempo of a deck to that of the deck it follows
  const matchTempo = useCallback((deckId: DeckId, masterId: DeckId) => {
    const live = audioEngine.getDeck(deckId);
    const master = audioEngine.getDeck(masterId);
    if (!live.track || !master.track) return;
    let rate = (gridFor(master.track).bpm * master.playbackRate * master.timeStretchRatio) / gridFor(live.track).bpm;
    while (rate > 1.4) rate /= 2;
    while (rate < 0.7) rate *= 2;
    if (Math.abs(live.playbackRate * live.timeStretchRatio - rate) > 0.0002) {
      audioEngine.setPlaybackRate(deckId, rate / live.timeStretchRatio);
    }
  }, []);

  // Line the beats of a playing deck up with the deck it follows
  const matchBeat = useCallback((deckId: DeckId, masterId: DeckId) => {
    const live = audioEngine.getDeck(deckId);
    const master = audioEngine.getDeck(masterId);
    if (!live.track || !master.track || !live.isPlaying || !master.isPlaying || live.loop) return;
    const grid = gridFor(live.track);
    let difference = beatPhase(gridFor(master.track), audioEngine.getCurrentTime(masterId)) - beatPhase(grid, audioEngine.getCurrentTime(deckId));
    if (difference > 0.5) difference -= 1;
    if (difference < -0.5) difference += 1;
    audioEngine.seek(deckId, audioEngine.getCurrentTime(deckId) + difference * (60 / grid.bpm));
  }, []);

  const following = useRef<Partial<Record<DeckId, { master: DeckId; playing: boolean }>>>({});

  const handleSync = useCallback((deckId: DeckId) => {
    const masterId = syncMaster(deckId);
    const live = audioEngine.getDeck(deckId);
    if (!masterId || !live.track) return;
    delete following.current[masterId];
    setDeckState(masterId, (d) => ({ ...d, syncActive: false }));
    following.current[deckId] = { master: masterId, playing: live.isPlaying };
    matchTempo(deckId, masterId);
    matchBeat(deckId, masterId);
    setDeckState(deckId, (d) => ({ ...d, syncActive: true }));
  }, [syncMaster, setDeckState, matchTempo, matchBeat]);

  const stopSync = useCallback((deckId: DeckId) => {
    delete following.current[deckId];
    setDeckState(deckId, (d) => ({ ...d, syncActive: false }));
  }, [setDeckState]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      for (const [id, follow] of Object.entries(following.current) as Array<[DeckId, { master: DeckId; playing: boolean }]>) {
        const live = audioEngine.getDeck(id);
        if (!live?.track) {
          delete following.current[id];
          continue;
        }
        matchTempo(id, follow.master);
        // Pressing play on a synced deck drops it in on the beat
        if (live.isPlaying && !follow.playing) matchBeat(id, follow.master);
        follow.playing = live.isPlaying;
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [matchTempo, matchBeat]);

  const handlePitchChange = useCallback((deckId: DeckId, pitchPercent: number) => {
    const live = audioEngine.getDeck(deckId);
    delete following.current[deckId];
    audioEngine.setPlaybackRate(deckId, (1 + pitchPercent / 100) / live.timeStretchRatio);
    setDeckState(deckId, (d) => ({ ...d, tempoPitch: pitchPercent, syncActive: false }));
  }, [setDeckState]);

  const handleKeyLockToggle = useCallback((deckId: DeckId) => {
    const next = !audioEngine.getDeck(deckId).keyLock;
    audioEngine.setKeyLock(deckId, next);
    setDeckState(deckId, (d) => ({ ...d, keyLock: next }));
  }, [setDeckState]);

  const storeHotCue = useCallback((deckId: DeckId, index: number, time: number | null) => {
    const deck = getDeckState(deckId);
    if (!deck.track) return;
    const hotCues = deck.hotCues.map((c, i) => (i !== index ? c : time === null ? null : makeHotCue(index, time)));
    saveCues(deck.track.id, { cue: deck.cuePoint, hot: hotCues.map((c) => c?.time ?? null) });
    setDeckState(deckId, (d) => ({ ...d, hotCues }));
  }, [getDeckState, setDeckState]);

  // An empty pad saves a cue; a saved one jumps to it
  const handleHotCue = useCallback((deckId: DeckId, index: number, andPlay?: boolean) => {
    const cue = getDeckState(deckId).hotCues[index];
    if (!cue) return storeHotCue(deckId, index, audioEngine.getCurrentTime(deckId));
    audioEngine.seek(deckId, cue.time);
    if (andPlay && !audioEngine.getDeck(deckId).isPlaying) audioEngine.play(deckId);
  }, [getDeckState, storeHotCue]);

  // Loops are measured in the song's own beats and start on the grid
  const startLoop = useCallback((deckId: DeckId, beats: number) => {
    const live = audioEngine.getDeck(deckId);
    if (!live.track) return;
    const grid = gridFor(live.track);
    const beat = 60 / grid.bpm;
    let start = live.loop?.start;
    if (start === undefined) {
      const step = beat * Math.min(1, beats);
      const now = audioEngine.getCurrentTime(deckId);
      start = Math.max(0, grid.offset + Math.floor((now - grid.offset) / step + 0.05) * step);
    }
    const end = Math.min(live.track.duration, start + beats * beat);
    if (end - start > 0.02) audioEngine.setLoop(deckId, { start, end });
  }, []);

  const handleSetLoopLength = useCallback((deckId: DeckId, beats: number) => {
    if (audioEngine.getDeck(deckId).loop && getDeckState(deckId).loopLength === beats) {
      audioEngine.setLoop(deckId, null);
      return;
    }
    startLoop(deckId, beats);
    setDeckState(deckId, (d) => ({ ...d, loopLength: beats }));
  }, [getDeckState, setDeckState, startLoop]);

  const handleToggleLoop = useCallback((deckId: DeckId) => {
    if (audioEngine.getDeck(deckId).loop) audioEngine.setLoop(deckId, null);
    else startLoop(deckId, getDeckState(deckId).loopLength);
  }, [getDeckState, startLoop]);

  const handleScrub = useCallback((deckId: DeckId, deltaTime: number) => {
    const current = audioEngine.getCurrentTime(deckId);
    audioEngine.seek(deckId, Math.max(0, current + deltaTime));
  }, []);

  const handleVolumeChange = useCallback((deckId: DeckId, val: number) => {
    audioEngine.setVolume(deckId, val);
    setDeckState(deckId, (d) => ({ ...d, volume: val }));
  }, [setDeckState]);

  // Automix controls: everything goes through the single AutomixEngine
  const startAutomixSession = useCallback(() => {
    const engine = automixHook.engine;
    if (engine.isRunning()) return true;
    const playlist = shownPlaylists.find((p) => p.id === activePlaylistId) || shownPlaylists[0];
    const candidates = (playlist?.tracks?.length ? playlist.tracks : tracks)
      .filter((t) => t && canLoadAudio(t) && t.bpm > 0 && t.duration > 0);
    if (candidates.length < 2) {
      setAutomixNotice('Add at least 2 analyzed tracks to the playlist to start Automix.');
      return false;
    }
    setAutomixNotice(null);
    const playing = deckA.isPlaying ? deckA.track : deckB.isPlaying ? deckB.track : null;
    const queue = generateSmartRandomQueue(candidates, playing).filter((t) => t.id !== playing?.id);
    engine.setQueue(queue);
    const begin = () => {
      automixHook.startAutomix();
      return engine.isRunning();
    };
    const first = queue.slice(0, 2);
    if (first.every((t) => t.audioBuffer)) return begin();
    // Read the first songs from disk before playback starts
    Promise.all(first.map((t) => ensureAudio(t, audioEngine.getContext())))
      .then(begin)
      .catch(() => setAutomixNotice('A song in this playlist could not be opened.'));
    return true;
  }, [shownPlaylists, activePlaylistId, tracks, deckA.isPlaying, deckA.track, deckB.isPlaying, deckB.track, automixHook]);

  const handleTriggerAutomix = useCallback(() => {
    if (automixHook.engine.isRunning()) automixHook.triggerTransition();
    else startAutomixSession();
  }, [automixHook, startAutomixSession]);

  const handleCancelAutomix = useCallback(() => {
    automixHook.abortTransition();
  }, [automixHook]);

  const handleStopAutomix = useCallback(() => {
    automixHook.stopAutomix();
    setAutomixNotice(null);
  }, [automixHook]);

  // Switching view ends automix but leaves the current song playing
  const handleLeaveAutomix = useCallback(() => {
    automixHook.engine.stop(true);
    setAutomixNotice(null);
  }, [automixHook]);

  const handleStopAndReturn = useCallback(() => {
    handleStopAutomix();
    setWorkspaceMode('two-deck');
  }, [handleStopAutomix]);

  useEffect(() => automixHook.engine.on('crossfader', setCrossfader), [automixHook.engine]);

  useEffect(() => {
    const transition = automixHook.activeTransition;
    setAutomix((prev) => ({
      ...prev,
      activeTransition: automixHook.state === 'MIXING',
      transitionProgress: automixHook.transitionProgress,
      targetDeck: transition?.incomingDeckId === 'A' ? 'A' : 'B',
      statusText:
        automixHook.state === 'IDLE' ? 'Automix Off'
          : automixHook.state === 'MIXING' ? 'Mixing...'
          : 'Automix On',
    }));
  }, [automixHook.state, automixHook.transitionProgress, automixHook.activeTransition]);

  // Transition style chosen on screen drives the engine
  const lastStyleRef = useRef(automix.transitionStyle);
  useEffect(() => {
    if (lastStyleRef.current === automix.transitionStyle) return;
    lastStyleRef.current = automix.transitionStyle;
    const modes = { smooth_blend: 'SMOOTH', eq_morph: 'CUT', stem_swap: 'MASHUP', filter_sweep: 'ECHO' } as const;
    automixHook.updateConfig({ transitionMode: modes[automix.transitionStyle as keyof typeof modes] ?? 'SMOOTH' });
  }, [automix.transitionStyle, automixHook]);

  // Saved settings take effect when the app starts and whenever they change
  useEffect(() => {
    audioEngine.crossfaderCurve = settings.crossfaderCurve;
    audioEngine.updateCrossfader(audioEngine.getCrossfaderPosition());
  }, [settings.crossfaderCurve]);

  const appliedOutput = useRef('');
  useEffect(() => {
    if (!settings.outputId && !appliedOutput.current) return;
    appliedOutput.current = settings.outputId;
    const context = audioEngine.getContext() as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    // An unplugged device is skipped; sound stays on the Windows default
    context.setSinkId?.(settings.outputId).catch((err) => console.warn('Could not use that sound output:', err));
  }, [settings.outputId]);

  const appliedKeyLock = useRef(true);
  useEffect(() => {
    if (appliedKeyLock.current === settings.keyLock) return;
    appliedKeyLock.current = settings.keyLock;
    audioEngine.getContext();
    (['A', 'B', 'C', 'D'] as const).forEach((id) => {
      audioEngine.setKeyLock(id, settings.keyLock);
      setDeckState(id, (d) => ({ ...d, keyLock: settings.keyLock }));
    });
  }, [settings.keyLock, setDeckState]);

  useEffect(() => automixHook.engine.setLibrary(tracks), [automixHook.engine, tracks]);

  useEffect(() => {
    automixHook.updateConfig(getSettings().automix);
  }, [automixHook.updateConfig]);

  const handleAutomixSetting = useCallback((change: Settings['automix']) => {
    automixHook.updateConfig(change);
    updateSettings({ automix: { ...getSettings().automix, ...change } });
  }, [automixHook.updateConfig]);

  // Library & File System Operations
  const commitToDeck = useCallback((deckId: 'A' | 'B' | 'C' | 'D', track: Track) => {
    delete following.current[deckId];
    audioEngine.loadTrack(deckId, track);
    setDeckState(deckId, (d) => ({ ...d, ...songFields(track), currentTime: 0, isPlaying: false }));
  }, [setDeckState]);

  const handleLoadTrackToDeck = useCallback((deckId: 'A' | 'B' | 'C' | 'D', track: Track) => {
    const request = (deckRequestRef.current[deckId] ?? 0) + 1;
    deckRequestRef.current[deckId] = request;
    if (track.audioBuffer) return commitToDeck(deckId, track);
    ensureAudio(track, audioEngine.getContext())
      .then(() => { if (deckRequestRef.current[deckId] === request) commitToDeck(deckId, track); })
      .catch(() => setLibraryNotice(`Could not open "${track.title}".`));
  }, [commitToDeck]);

  const addToLibrary = useCallback((added: Track[]) => {
    setTracks((prev) => [...added, ...prev]);
    setPlaylists((prev) =>
      prev.map((pl) =>
        pl.id === 'pl-local' || pl.id === 'pl-all'
          ? { ...pl, tracks: [...added, ...pl.tracks] }
          : pl
      )
    );
  }, []);

  // Bring back saved songs and crates. Audio is read later, when a song is used.
  useEffect(() => {
    if (restoreRef.current) return;
    restoreRef.current = (async () => {
      try {
        const restored = (await loadStoredTracks()).map((saved) => {
          const track: Track = { ...saved.track };
          knownFilesRef.current.set(saved.sig, track);
          markStored(saved.id);
          return track;
        });
        addToLibrary(restored);
        const crates: Array<{ id: string; name: string; parentId?: string; color?: string; iconType?: Playlist['iconType']; smartCriteria?: Playlist['smartCriteria']; trackIds: string[] }> =
          JSON.parse(localStorage.getItem('lazzydj.crates') || '[]');
        // Once crates have been saved this way, the saved list is the whole list
        const complete = localStorage.getItem('lazzydj.crates.full') === '1';
        setPlaylists((prev) => {
          const all = prev.find((p) => p.id === 'pl-all')?.tracks ?? [];
          const byId = new Map(all.map((t) => [t.id, t]));
          return [
            ...prev.filter((p) => p.id === 'pl-all' || (!complete && !crates.some((c) => c.id === p.id))),
            // The old demo crates are dropped unless they hold your own songs
            ...crates.filter((c) => !(((c.id === 'pl-main' && c.name === 'Main Stage Tech') || (c.id === 'pl-dnb' && c.name === 'Fast Bass & DnB')) && !c.trackIds.some((id) => byId.has(id)))).map(({ trackIds, ...crate }) => ({
              ...crate,
              isCustom: true,
              tracks: trackIds.map((id) => byId.get(id)).filter((t): t is Track => !!t),
            })),
          ];
        });
        setLibraryReady(true);
      } catch (err) {
        console.error('Could not open the saved library:', err);
        setLibraryNotice('Your saved songs could not be opened.');
      }
    })();
  }, [addToLibrary]);

  // Remember crates and the songs in them
  useEffect(() => {
    if (!libraryReady) return;
    const crates = playlists
      .filter((p) => p.isCustom)
      .map(({ id, name, parentId, color, iconType, smartCriteria, tracks: songs }) => ({ id, name, parentId, color, iconType, smartCriteria, trackIds: songs.map((t) => t.id) }));
    localStorage.setItem('lazzydj.crates', JSON.stringify(crates));
    localStorage.setItem('lazzydj.crates.full', '1');
  }, [playlists, libraryReady]);

  const addToCrate = useCallback((match: { id?: string; name?: string }, track: Track) => {
    setPlaylists((prev) => {
      const current = prev.find((p) => p.id === 'pl-all')?.tracks.find((t) => t.id === track.id) ?? track;
      const crate = prev.find((p) => p.isCustom && (match.id ? p.id === match.id : p.name === match.name));
      if (!crate) {
        if (!match.name) return prev;
        const id = `pl-custom-folder-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        return [...prev, { id, name: match.name, tracks: [current], isCustom: true, iconType: 'crate' as const, color: '#06b6d4' }];
      }
      if (crate.smartCriteria || crate.tracks.some((t) => t.id === track.id)) return prev;
      return prev.map((p) => (p === crate ? { ...p, tracks: [...p.tracks, current] } : p));
    });
  }, []);

  const handleAddTracksFromFiles = useCallback(async (input: FileList | File[] | ImportItem[]): Promise<Track[]> => {
    // Folders also contain artwork and text files, so keep audio only
    const items = toImportItems(input).filter((i) => isAudioFile(i.file));
    const failed: string[] = [];
    const notSaved: string[] = [];
    const result: Track[] = [];
    let duplicates = 0;
    setLibraryNotice(items.length ? null : 'No audio files found in that selection.');
    await restoreRef.current;
    navigator.storage?.persist?.();

    for (const [index, { file, folder }] of items.entries()) {
      if (items.length > 3) setLibraryNotice(`Adding song ${index + 1} of ${items.length}...`);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const sig = fileSignature(file);
      let track = knownFilesRef.current.get(sig);
      if (track) {
        duplicates++;
      } else {
        try {
          track = await audioEngine.decodeLocalFile(file);
        } catch (err) {
          console.error('Error decoding audio file:', file.name, err);
          failed.push(file.name);
          continue;
        }
        knownFilesRef.current.set(sig, track);
        addToLibrary([track]);
        try {
          await saveStoredTrack(track, file);
          markStored(track.id);
          holdAudio(track);
          audioEngine.releaseUnusedAudio();
        } catch (err) {
          console.error('Error saving audio file:', file.name, err);
          notSaved.push(file.name);
        }
      }
      result.push(track);
      if (folder) addToCrate({ name: folder }, track);
    }

    const messages = [
      failed.length ? `Could not load: ${failed.join(', ')}.` : '',
      notSaved.length ? `Added but not saved for next time: ${notSaved.join(', ')}.` : '',
      duplicates ? `${duplicates} already in your library.` : '',
    ].filter(Boolean);
    if (items.length) setLibraryNotice(messages.join(' ') || null);
    return result;
  }, [addToLibrary, addToCrate]);

  const handleRemoveTracks = useCallback(async (list: Track[]) => {
    const mine = list.filter((t) => t.source === 'local');
    if (!mine.length) return;
    const what = mine.length === 1 ? `"${mine[0].title}"` : `${mine.length} songs`;
    if (!window.confirm(`Remove ${what} from your library? The original files are not deleted.`)) return;
    for (const track of mine) {
      try {
        await removeStoredTrack(track.id);
      } catch (err) {
        console.error('Could not remove the saved song:', err);
        setLibraryNotice(`"${track.title}" could not be removed.`);
        continue;
      }
      for (const [sig, known] of knownFilesRef.current) if (known.id === track.id) knownFilesRef.current.delete(sig);
      forgetAudio(track.id);
      removeStems(track.id).catch((err) => console.error('Could not remove the stems:', err));
      automixHook.engine.removeFromQueue(track.id);
      setTracks((prev) => prev.filter((t) => t.id !== track.id));
      setPlaylists((prev) => prev.map((pl) => ({ ...pl, tracks: pl.tracks.filter((t) => t.id !== track.id) })));
    }
  }, [automixHook.engine]);
  const handleRemoveTrack = useCallback((track: Track) => handleRemoveTracks([track]), [handleRemoveTracks]);

  // Previous / next song from the list shown in the library
  const stepTrack = useCallback((deckId: DeckId, direction: 1 | -1) => {
    const current = audioEngine.getDeck(deckId).track;
    const playlist = shownPlaylists.find((p) => p.id === activePlaylistId);
    let list = (playlist?.tracks ?? tracks).filter(canLoadAudio);
    if (!list.some((t) => t.id === current?.id)) list = tracks.filter(canLoadAudio);
    if (!list.length) return;
    const index = list.findIndex((t) => t.id === current?.id);
    handleLoadTrackToDeck(deckId, list[(index + direction + list.length) % list.length]);
  }, [shownPlaylists, activePlaylistId, tracks, handleLoadTrackToDeck]);

  const handleEject = useCallback((deckId: DeckId) => {
    deckRequestRef.current[deckId] = (deckRequestRef.current[deckId] ?? 0) + 1;
    audioEngine.unload(deckId);
    setDeckState(deckId, (d) => ({ ...createInitialDeckState(deckId, d.key, d.camelotKey), volume: d.volume }));
  }, [setDeckState]);

  // Drag a song from the library (or from Windows) onto a deck
  const handleDeckDragOver = (e: React.DragEvent) => {
    const types = e.dataTransfer.types;
    if (!types.includes(TRACK_DRAG_TYPE) && !types.includes('Files')) return;
    const deck = (e.target as HTMLElement).closest('[data-deck]');
    document.querySelectorAll('[data-drop]').forEach((el) => el !== deck && el.removeAttribute('data-drop'));
    if (!deck) return;
    e.preventDefault();
    deck.setAttribute('data-drop', '');
  };

  const handleDeckDragLeave = (e: React.DragEvent) => {
    const deck = (e.target as HTMLElement).closest('[data-deck]');
    if (deck && !deck.contains(e.relatedTarget as Node)) deck.removeAttribute('data-drop');
  };

  const handleDeckDrop = async (e: React.DragEvent) => {
    const deck = (e.target as HTMLElement).closest('[data-deck]');
    if (!deck) return;
    e.preventDefault();
    deck.removeAttribute('data-drop');
    const deckId = deck.getAttribute('data-deck') as 'A' | 'B' | 'C' | 'D';
    const id = e.dataTransfer.getData(TRACK_DRAG_TYPE);
    const track = id
      ? tracks.find((t) => t.id === id)
      : (await handleAddTracksFromFiles(await itemsFromDrop(e.dataTransfer)))[0];
    if (!track) return;
    handleLoadTrackToDeck(deckId, track);
    setDroppedLoad((prev) => ({ deckId, track, n: (prev?.n ?? 0) + 1 }));
  };

  // A file dropped outside a drop area must not make the app open it
  useEffect(() => {
    const block = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);

  const handleCreatePlaylist = useCallback((name: string, smartCriteria?: Playlist['smartCriteria'], options: { folder?: boolean; parentId?: string; tracks?: Track[] } = {}) => {
    const newPl: Playlist = {
      id: `pl-${smartCriteria ? 'smart-' : options.folder ? 'folder-' : 'custom-'}${Date.now()}`,
      name,
      tracks: options.tracks ?? [],
      smartCriteria,
      parentId: options.parentId,
      isCustom: true,
      iconType: options.folder ? 'folder' : smartCriteria ? 'smart' : 'crate',
      color: smartCriteria ? '#f59e0b' : '#06b6d4',
    };
    setPlaylists((prev) => [...prev, newPl]);
    setActivePlaylistId(newPl.id);
    return newPl.id;
  }, []);

  const handleDeletePlaylist = useCallback((id: string) => {
    if (id === STEMS_CRATE) return;
    setPlaylists((prev) => {
      const gone = prev.find((p) => p.id === id);
      return prev.filter((p) => p.id !== id).map((p) => (p.parentId === id ? { ...p, parentId: gone?.parentId } : p));
    });
    setActivePlaylistId('pl-all');
  }, []);

  const handleRenamePlaylist = useCallback((id: string, name: string) => {
    setPlaylists((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
  }, []);

  const handleMovePlaylist = useCallback((id: string, parentId?: string) => {
    // A folder can't go inside itself
    setPlaylists((prev) => (isInside(prev, parentId, id) ? prev : prev.map((p) => (p.id === id ? { ...p, parentId } : p))));
  }, []);

  const handleShiftPlaylist = useCallback((id: string, delta: 1 | -1) => {
    setPlaylists((prev) => {
      const from = prev.findIndex((p) => p.id === id);
      if (from < 0) return prev;
      const same = prev.map((p, i) => (p.id !== 'pl-all' && p.parentId === prev[from].parentId ? i : -1)).filter((i) => i >= 0);
      const to = same[same.indexOf(from) + delta];
      if (to === undefined) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  }, []);

  const handleAddToCrate = useCallback((crateId: string, songs: Track[]) => {
    songs.forEach((track) => addToCrate({ id: crateId }, track));
  }, [addToCrate]);

  const handleRemoveFromCrate = useCallback((crateId: string, trackIds: string[]) => {
    setPlaylists((prev) => prev.map((p) => (p.id === crateId ? { ...p, tracks: p.tracks.filter((t) => !trackIds.includes(t.id)) } : p)));
  }, []);

  const handleUpdateTrack = useCallback((updatedTrack: Track) => {
    holdAudio(updatedTrack);
    automixHook.engine.updateTrack(updatedTrack);
    // A deck holding this song takes the new tempo and key straight away
    (['A', 'B', 'C', 'D'] as const).forEach((id) => {
      const live = audioEngine.getDeck(id);
      if (live?.track?.id !== updatedTrack.id) return;
      const next = { ...updatedTrack, audioBuffer: live.track.audioBuffer };
      live.track = next;
      setDeckState(id, (d) => ({ ...d, track: next, bpm: next.bpm * (d.bpm / (d.originalBpm || d.bpm || 1)), originalBpm: next.bpm, key: next.key, camelotKey: next.camelotKey, originalKey: next.key }));
    });
    updateStoredTrack(updatedTrack).catch((err) => console.error('Could not save track changes:', err));
    setTracks((prev) => prev.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)));
    setPlaylists((prev) =>
      prev.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)),
      }))
    );
  }, []);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  // Measure tempo, key and waveform again for every song added from this computer
  const handleAnalyzeLibrary = useCallback(async (onProgress: (done: number, total: number) => void) => {
    const mine = tracksRef.current.filter((t) => t.source === 'local' && canLoadAudio(t));
    if (!mine.length) {
      setLibraryNotice('Add your own songs first, then press Analyze.');
      return;
    }
    let failed = 0;
    onProgress(0, mine.length);
    for (const [index, track] of mine.entries()) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      try {
        const result = await audioEngine.analyzeTrack(track);
        const latest = tracksRef.current.find((t) => t.id === track.id);
        if (latest) {
          // Values corrected by hand stay as they are
          if (latest.bpmLocked) result.bpm = latest.bpm;
          if (latest.keyLocked) Object.assign(result, { key: latest.key, camelotKey: latest.camelotKey });
          handleUpdateTrack({ ...latest, ...result, audioBuffer: track.audioBuffer });
        }
      } catch (err) {
        console.error('Could not analyze:', track.title, err);
        failed++;
      }
      audioEngine.releaseUnusedAudio();
      onProgress(index + 1, mine.length);
    }
    setLibraryNotice(`Analyzed ${mine.length - failed} songs.${failed ? ` ${failed} could not be read.` : ''}`);
  }, [handleUpdateTrack]);

  // Forget hand corrections and measure one song again
  const handleReanalyzeTrack = useCallback(async (track: Track) => {
    const result = await audioEngine.analyzeTrack(track);
    const latest = tracksRef.current.find((t) => t.id === track.id) || track;
    handleUpdateTrack({ ...latest, ...result, bpmLocked: false, keyLocked: false });
    audioEngine.releaseUnusedAudio();
  }, [handleUpdateTrack]);

  const handleExportLibrary = useCallback(() => {
    const blob = new Blob([JSON.stringify(makeBackup(shownPlaylists, tracks), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LazzyDJ_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [shownPlaylists, tracks]);

  const handleImportLibrary = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // lets the same file be picked again
    if (!file) return;
    try {
      const result = readBackup(JSON.parse(await file.text()) as Backup, playlists, tracks);
      setPlaylists(result.playlists);
      result.changed.forEach(handleUpdateTrack);
      setLibraryNotice(
        `Restored ${result.crates} crates and ${result.found} songs' details.` +
        (result.missing ? ` ${result.missing} songs in the backup are not in your library; add them and import again.` : '')
      );
    } catch (err) {
      console.error('Could not read the backup:', err);
      setLibraryNotice('That file is not a LazzyDJ backup.');
    }
  }, [playlists, tracks, handleUpdateTrack]);

  // MiniController Floating HUD state
  const [showMiniController, setShowMiniController] = useState(false);

  // Map Automix transition style to MiniTransitionMode
  const miniTransitionMode: MiniTransitionMode = useMemo(() => {
    switch (automix.transitionStyle) {
      case 'eq_morph':
        return 'Cut';
      case 'stem_swap':
        return 'Mashup';
      case 'filter_sweep':
        return 'Echo';
      case 'smooth_blend':
      default:
        return 'Smooth';
    }
  }, [automix.transitionStyle]);

  // Derive active and next track for MiniController
  const miniAutomixState: MiniAutomixState = useMemo(() => {
    const isPlayingA = deckA.isPlaying;
    const isPlayingB = deckB.isPlaying;
    const activeDeck = isPlayingB && !isPlayingA ? deckB : deckA;
    const targetDeck = activeDeck.deckId === 'A' ? deckB : deckA;

    const currentTrack = activeDeck.track;
    const nextTrack = targetDeck.track || tracks.find((t) => t.id !== currentTrack?.id) || null;

    return {
      isActive: automix.activeTransition || isPlayingA || isPlayingB,
      isPaused: !automix.activeTransition && !isPlayingA && !isPlayingB,
      currentTrack,
      nextTrack,
      bpm: {
        outgoing: Math.round(activeDeck.bpm),
        incoming: Math.round(targetDeck.bpm || activeDeck.bpm),
      },
      transitionMode: miniTransitionMode,
      transitionProgress: automix.transitionProgress,
    };
  }, [deckA, deckB, tracks, automix.activeTransition, automix.transitionProgress, miniTransitionMode]);

  const handleMiniPause = useCallback(() => {
    if (automix.activeTransition) {
      handleCancelAutomix();
    } else {
      if (deckA.isPlaying) handlePlayPause('A');
      if (deckB.isPlaying) handlePlayPause('B');
      if (deckC.isPlaying) handlePlayPause('C');
      if (deckD.isPlaying) handlePlayPause('D');
    }
  }, [automix.activeTransition, deckA.isPlaying, deckB.isPlaying, deckC.isPlaying, deckD.isPlaying, handleCancelAutomix, handlePlayPause]);

  const handleMiniResume = useCallback(() => {
    if (automixHook.engine.isRunning() && !deckA.isPlaying && !deckB.isPlaying) automixHook.engine.resume();
    else handleTriggerAutomix();
  }, [automixHook, deckA.isPlaying, deckB.isPlaying, handleTriggerAutomix]);

  const handleMiniSkip = useCallback(() => {
    handleTriggerAutomix();
  }, [handleTriggerAutomix]);

  const handleMiniTransitionModeChange = useCallback((mode: MiniTransitionMode) => {
    let style: AutoMixConfig['transitionStyle'] = 'smooth_blend';
    if (mode === 'Cut') style = 'eq_morph';
    else if (mode === 'Mashup') style = 'stem_swap';
    else if (mode === 'Echo') style = 'filter_sweep';

    setAutomix((prev) => ({
      ...prev,
      transitionStyle: style,
    }));
  }, []);

  // Web MIDI Controller Integration Hook
  const midi = useMidiController({
    onDeckPlayPause: (deckId) => handlePlayPause(deckId),
    onDeckCue: (deckId) => handleCue(deckId),
    onDeckSync: (deckId) => handleSync(deckId),
    onDeckPitch: (deckId, pitchPercent) => handlePitchChange(deckId, pitchPercent),
    onDeckJog: (deckId, deltaSec) => handleScrub(deckId, deltaSec),
    onMixerVolume: (deckId, vol) => handleVolumeChange(deckId, vol),
    onCrossfader: (pos) => setCrossfader(pos),
    onAutomixStart: () => handleTriggerAutomix(),
    onAutomixPauseResume: () => {
      if (miniAutomixState.isActive && !miniAutomixState.isPaused) handleMiniPause();
      else handleMiniResume();
    },
    onAutomixStop: () => handleStopAutomix(),
    onAutomixSkip: () => handleMiniSkip(),
    onDeckHotCue: (deckId, index) => handleHotCue(deckId, index),
    onDeckLoop: (deckId, change) => {
      if (change === 'toggle') return handleToggleLoop(deckId);
      const length = getDeckState(deckId).loopLength * (change === 'half' ? 0.5 : 2);
      if (length < 0.125 || length > 16) return;
      if (audioEngine.getDeck(deckId).loop) handleSetLoopLength(deckId, length);
      else setDeckState(deckId, (d) => ({ ...d, loopLength: length }));
    },
    onDeckStem: (deck, action) => { stemAction(deck, action).catch((err) => console.error('Could not use the stems:', err)); },
    onEffect: (name) => {
      if (name === 'off') return allEffectsOff();
      if (getSettings().effectsOff.includes(name as FxName)) return;
      const playing = [deckA, deckB, deckC, deckD].find((d) => d.isPlaying) ?? deckA;
      audioEngine.getContext();
      toggleEffect(name as FxName, playing.bpm || 120);
    },
  });

  // The PC stays awake while music is playing (the screen may still turn off)
  const musicOn = deckA.isPlaying || deckB.isPlaying || deckC.isPlaying || deckD.isPlaying;
  useEffect(() => {
    (window as unknown as { lazydj?: { keepAwake?: (on: boolean) => void } }).lazydj?.keepAwake?.(musicOn);
  }, [musicOn]);

  // Stems Prepare is always there, just under the whole library
  useEffect(() => {
    if (!libraryReady || playlists.some((p) => p.id === STEMS_CRATE)) return;
    const crate: Playlist = { id: STEMS_CRATE, name: 'Stems Prepare', tracks: [], isCustom: true, iconType: 'crate', color: '#a855f7' };
    setPlaylists((prev) => (prev.some((p) => p.id === STEMS_CRATE) ? prev : [...prev.slice(0, 1), crate, ...prev.slice(1)]));
  }, [libraryReady, playlists]);

  // Songs put in Stems Prepare are split ahead of time
  const stemCrate = playlists.find((p) => p.id === STEMS_CRATE)?.tracks;
  const stemCrateKey = stemCrate?.map((t) => t.id).join() ?? '';
  const stemAsked = useRef(new Set<string>());
  useEffect(() => {
    if (!libraryReady) return;
    const songs = stemCrate ?? [];
    const ids = new Set<string>(songs.map((t) => t.id));
    keepStems([...ids]);
    unqueueStems([...stemAsked.current].filter((id) => !ids.has(id)));
    const fresh = songs.filter((t) => !stemAsked.current.has(t.id));
    stemAsked.current = ids;
    prepareStems(fresh);
  }, [libraryReady, stemCrateKey]);

  // Optional: split each song as it goes on a deck
  const { stemsOnLoad } = useSettings();
  const stemLoaded = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!stemsOnLoad) { stemLoaded.current = {}; return; }
    [deckA, deckB, deckC, deckD].forEach((deck, i) => {
      if (!deck.track || stemLoaded.current[i] === deck.track.id) return;
      stemLoaded.current[i] = deck.track.id;
      prepareStems([deck.track], true);
    });
  }, [stemsOnLoad, deckA.track?.id, deckB.track?.id, deckC.track?.id, deckD.track?.id]);

  // Workspace Mode Selector Handler (2 Deck, 4 Deck, Automix)
  // Ensures Automix is strictly and idempotently stopped when leaving Automix mode
  const handleSelectWorkspaceMode = useCallback(
    (mode: WorkspaceMode) => {
      setIsLibraryMaximized(false);
      if (mode === 'two-deck') {
        setWorkspaceMode('two-deck');
        setAutomixNotice(null);
        handleLeaveAutomix();
      } else if (mode === 'four-deck') {
        // True 4-Deck Workspace is now operational with full Decks C & D routing!
        setWorkspaceMode('four-deck');
        setAutomixNotice(null);
        handleLeaveAutomix();
      } else if (mode === 'automix') {
        if (startAutomixSession()) setWorkspaceMode('automix');
      }
    },
    [handleLeaveAutomix, startAutomixSession]
  );

  // Keyboard shortcuts (the list is in utils/shortcuts.ts)
  const shortcutRef = useRef<(e: KeyboardEvent) => void>(() => {});
  shortcutRef.current = (e: KeyboardEvent) => {
    if (e.key === 'F1') {
      e.preventDefault();
      setSettingsPage('keyboard');
      setIsSettingsOpen(true);
      return;
    }
    if (shortcutBlocked(e)) return;
    const onDeck = (deckId: DeckId, action: (id: DeckId) => void) => () => { if (getDeckState(deckId).track) action(deckId); };
    const fade = (position: number) => setCrossfader(Math.max(-1, Math.min(1, position)));
    const volume = (change: number) => setMasterVolume((v) => Math.round(Math.max(0, Math.min(1, v + change)) * 100) / 100);
    const modes: MiniTransitionMode[] = ['Smooth', 'Cut', 'Mashup', 'Echo'];
    const actions: Record<string, () => void> = {
      q: onDeck('A', handlePlayPause), w: onDeck('A', handleCue), e: onDeck('A', handleSync),
      i: onDeck('B', handlePlayPause), o: onDeck('B', handleCue), p: onDeck('B', handleSync),
      ',': () => fade(crossfader - 0.1), '.': () => fade(crossfader + 0.1), '/': () => fade(0),
      '-': () => volume(-0.05), '=': () => volume(0.05),
      ' ': () => {
        if (miniAutomixState.isActive && !miniAutomixState.isPaused) handleMiniPause();
        else handleMiniResume();
      },
      arrowright: handleMiniSkip,
      m: () => setShowMiniController((prev) => !prev),
      f2: () => handleSelectWorkspaceMode('two-deck'),
      f3: () => handleSelectWorkspaceMode('four-deck'),
      f4: () => handleSelectWorkspaceMode('automix'),
      l: () => setIsLibraryMaximized((prev) => !prev),
    };
    modes.forEach((mode, index) => { actions[String(index + 1)] = () => handleMiniTransitionModeChange(mode); });
    const action = actions[e.key.toLowerCase()];
    if (!action) return;
    e.preventDefault();
    // Holding a key down only repeats the crossfader and volume
    if (!e.repeat || [',', '.', '-', '='].includes(e.key)) action();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => shortcutRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const renderDeck = (deck: DeckState, mirrored: boolean) => {
    const id = deck.deckId;
    const masterId = syncMaster(id);
    const isSynced = deck.syncActive;
    const sides = ['A', 'THRU', 'B'] as const;
    return (
      <Deck
        deck={deck}
        mirrored={mirrored}
        isSynced={isSynced}
        onPlayPause={() => handlePlayPause(id)}
        onCue={() => handleCue(id)}
        onSync={() => (isSynced ? stopSync(id) : handleSync(id))}
        onPrevious={() => (deck.currentTime > 2 || deck.isPlaying ? audioEngine.seek(id, 0) : stepTrack(id, -1))}
        onNext={() => stepTrack(id, 1)}
        onEject={() => handleEject(id)}
        onRestart={() => audioEngine.seek(id, 0)}
        onPitchChange={(val) => handlePitchChange(id, val)}
        onKeyLockToggle={() => handleKeyLockToggle(id)}
        onHotCue={(index, andPlay) => handleHotCue(id, index, andPlay)}
        onClearHotCue={(index) => storeHotCue(id, index, null)}
        onToggleLoop={() => handleToggleLoop(id)}
        onSetLoopLength={(beats) => handleSetLoopLength(id, beats)}
        onVolumeChange={(val) => handleVolumeChange(id, val)}
        onScrub={(dt) => handleScrub(id, dt)}
        onSeek={(time) => audioEngine.seek(id, time)}
        crossfaderSide={crossfaderAssign[id]}
        onCrossfaderSide={workspaceMode === 'four-deck'
          ? () => handleCrossfaderAssignChange(id, sides[(sides.indexOf(crossfaderAssign[id]) + 1) % 3])
          : undefined}
      />
    );
  };

  const renderConsole = (decks: DeckState[]) => (
    <CenterConsole
      decks={decks}
      crossfader={crossfader}
      onCrossfaderChange={setCrossfader}
      masterVolume={masterVolume}
      onMasterVolumeChange={setMasterVolume}
      masterVu={masterVu}
      onScrub={handleScrub}
      onMixNow={handleTriggerAutomix}
      onCloneDeck={(from, to) => {
        const source = audioEngine.getDeck(from);
        // Never replace a song that is currently playing
        if (!source.track || audioEngine.getDeck(to).isPlaying) return;
        handleLoadTrackToDeck(to, source.track);
        audioEngine.setPlaybackRate(to, (source.playbackRate * source.timeStretchRatio) / audioEngine.getDeck(to).timeStretchRatio);
        audioEngine.seek(to, audioEngine.getCurrentTime(from));
        if (source.isPlaying) audioEngine.play(to);
      }}
    />
  );

  const {
    containerRef: splitContainerRef,
    deckHeight,
    maxDeckHeight,
    minDeckHeight,
    isDragging: isSplitterDragging,
    setIsDragging: setIsSplitterDragging,
    updateDeckHeight,
  } = useWorkspaceSplitter({ minLibraryHeight: 280, splitterHeight: 40, defaultRatio: 0.44 });

  const heightBeforeFour = useRef<number | null>(Number(localStorage.getItem('lazzydj.heightBeforeFour')) || null);
  useEffect(() => {
    if (workspaceMode === 'four-deck' && heightBeforeFour.current === null && deckHeight !== null) {
      heightBeforeFour.current = deckHeight;
      localStorage.setItem('lazzydj.heightBeforeFour', String(deckHeight));
      updateDeckHeight(Math.max(deckHeight, maxDeckHeight));
    } else if (workspaceMode !== 'four-deck' && heightBeforeFour.current !== null) {
      updateDeckHeight(heightBeforeFour.current);
      heightBeforeFour.current = null;
      localStorage.removeItem('lazzydj.heightBeforeFour');
    }
  }, [workspaceMode, deckHeight, maxDeckHeight, updateDeckHeight]);

  const handleSplitterPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setIsSplitterDragging(true);

    if (isLibraryMaximized) {
      setIsLibraryMaximized(false);
    }

    const startY = e.clientY;
    const startH = deckHeight ?? 320;

    const onPointerMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const deltaY = ev.clientY - startY;
      updateDeckHeight(startH + deltaY);
    };

    const onPointerUp = (ev: PointerEvent) => {
      setIsSplitterDragging(false);
      try {
        if (handle.hasPointerCapture(ev.pointerId)) {
          handle.releasePointerCapture(ev.pointerId);
        }
      } catch {
        // safe
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }, [deckHeight, isLibraryMaximized, setIsSplitterDragging, updateDeckHeight]);

  const handleSplitterKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isLibraryMaximized) {
      if (e.key === 'ArrowDown' || e.key === 'Home') {
        e.preventDefault();
        setIsLibraryMaximized(false);
        updateDeckHeight(minDeckHeight);
        return;
      }
    }
    const current = deckHeight ?? 400;
    const step = 20;
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      updateDeckHeight(current - step);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      updateDeckHeight(current + step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      updateDeckHeight(minDeckHeight);
    } else if (e.key === 'End') {
      e.preventDefault();
      updateDeckHeight(maxDeckHeight);
    }
  }, [deckHeight, isLibraryMaximized, maxDeckHeight, minDeckHeight, updateDeckHeight]);

  return (
    <div className={`app-shell w-full min-w-0 bg-[#07090e] text-slate-100 select-none font-sans ${isLibraryMaximized ? 'app-shell--library-maximized' : ''}`}>
      {/* 1. REGION 1: HEADER (Title Bar, Workspace Mode Selector, Notices, Master Waveform Canvas) */}
      <header className="shrink-0 flex flex-col w-full z-20">
        <TitleBar
          latencyMs={latencyStats.latencyMs}
          sampleRate={latencyStats.sampleRate}
          masterVolume={masterVolume}
          onMasterVolumeChange={setMasterVolume}
          workspaceMode={workspaceMode}
          onSelectWorkspaceMode={handleSelectWorkspaceMode}
          masterVu={masterVu}
          isAutomixActive={automixHook.state !== 'IDLE'}
          onStopAutomix={handleStopAndReturn}
          onOpenMidiModal={() => { setSettingsPage('midi'); setIsSettingsOpen(true); }}
          onOpenSettings={() => { setSettingsPage('sound'); setIsSettingsOpen(true); }}
          midiDeviceCount={midi.devices.length}
          isMidiConnected={midi.isEnabled}
        />

        {/* Inline Notice Banner */}
        {automixNotice && (
          <div
            id="automix-inline-notice"
            className="bg-amber-950/90 border-b border-amber-500/70 px-4 py-2 text-xs font-mono text-amber-200 flex items-center justify-between shadow-md shrink-0"
            role="alert"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{automixNotice}</span>
            </div>
            <button
              onClick={() => setAutomixNotice(null)}
              className="text-amber-400 hover:text-amber-100 p-0.5 rounded cursor-pointer transition-colors"
              title="Dismiss notice"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {libraryNotice && (
          <div
            id="library-inline-notice"
            className="bg-amber-950/90 border-b border-amber-500/70 px-4 py-2 text-xs font-mono text-amber-200 flex items-center justify-between gap-2 shadow-md shrink-0"
            role="alert"
          >
            <span>{libraryNotice}</span>
            <button
              onClick={() => setLibraryNotice(null)}
              className="text-amber-400 hover:text-amber-100 p-0.5 rounded cursor-pointer"
              title="Dismiss notice"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 2. Master Waveforms (Stacked Real-Time Dual Running Waveform Canvas, Collapsible) */}
        {!isLibraryMaximized && (
          <WaveformDisplay
            decks={workspaceMode === 'four-deck' ? [deckA, deckB, deckC, deckD] : [deckA, deckB]}
            automix={automix}
            isVisible={isWaveformVisible}
            onToggleVisible={() => updateSettings({ showWaveforms: !getSettings().showWaveforms })}
          />
        )}
      </header>

      {/* 2. REGION 2 & 3: BOUNDED RESIZABLE WORKSPACE SPLIT (Decks + Handle + Library) */}
      <div ref={splitContainerRef} className="app-workspace-split w-full flex flex-col">
        {workspaceMode === 'automix' && !isLibraryMaximized ? (
          <div className="am-page">
            <AutomixPanel
              availableTracks={tracks}
              currentTrack={deckA.isPlaying ? deckA.track : deckB.isPlaying ? deckB.track : deckA.track}
              nextTrack={deckA.isPlaying ? deckB.track : deckA.track}
              onClose={() => handleSelectWorkspaceMode('two-deck')}
              onFullLibrary={() => setIsLibraryMaximized(true)}
              paused={miniAutomixState.isPaused}
              onPause={handleMiniPause}
              onResume={handleMiniResume}
              autoFx={autoFx}
            />
          </div>
        ) : (
        <>
        {/* DECK & MIXER PANE */}
        <FitPane
          id="deck-mixer-pane"
          onDragOver={handleDeckDragOver}
          onDragLeave={handleDeckDragLeave}
          onDrop={handleDeckDrop}
          className="deck-mixer-pane w-full min-w-0 p-2 pb-1 flex flex-col shrink-0"
          style={
            isLibraryMaximized
              ? { height: 'auto', minHeight: 0 }
              : ({ '--deck-height': `${deckHeight ?? 360}px` } as React.CSSProperties)
          }
        >
        {isLibraryMaximized && workspaceMode === 'automix' ? (
          <div className="am-libbar">
            <span>AUTOMIX {automixHook.state}</span>
            <span>Now playing<b>{(deckA.isPlaying ? deckA.track : deckB.isPlaying ? deckB.track : null)?.title ?? 'nothing yet'}</b></span>
            <span>In queue<b>{automixHook.queue.length}</b></span>
            {autoFx && <span>Effect<b>{autoFx.toUpperCase()}</b></span>}
            <button id="btn-back-to-automix" className="dk-btn dk-on" onClick={() => setIsLibraryMaximized(false)}>BACK TO AUTOMIX</button>
          </div>
        ) : isLibraryMaximized ? (
          <LibraryDeckStrip
            decks={[deckA, deckB, deckC, deckD]}
            onPlayPause={handlePlayPause}
            onSeek={(id, time) => audioEngine.seek(id, time)}
            onRestore={() => setIsLibraryMaximized(false)}
          />
        ) : workspaceMode === 'four-deck' ? (
          <div className="dk-grid dk-grid--four shrink-0">
            <div className="dk-side">{renderDeck(deckA, false)}{renderDeck(deckC, false)}</div>
            {renderConsole([deckA, deckB, deckC, deckD])}
            <div className="dk-side">{renderDeck(deckB, true)}{renderDeck(deckD, true)}</div>
          </div>
        ) : (
          <div className="dk-grid shrink-0">
            <div className="dk-side">{renderDeck(deckA, false)}</div>
            {renderConsole([deckA, deckB])}
            <div className="dk-side">{renderDeck(deckB, true)}</div>
          </div>
        )}
        </FitPane>

        {/* RESIZABLE VERTICAL WORKSPACE SPLITTER */}
        {workspaceMode !== 'automix' && (
        <WorkspaceResizeHandle
          deckHeight={deckHeight}
          minDeckHeight={minDeckHeight}
          maxDeckHeight={maxDeckHeight}
          isDragging={isSplitterDragging}
          isLibraryMaximized={isLibraryMaximized}
          onStartDrag={handleSplitterPointerDown}
          onKeyDown={handleSplitterKeyDown}
          onRestore={() => setIsLibraryMaximized(false)}
          onFullLibrary={() => setIsLibraryMaximized(true)}
          trackCount={tracks.length}
          onScrollToDecks={() => updateDeckHeight(maxDeckHeight)}
          onScrollToLibrary={() => updateDeckHeight(minDeckHeight)}
        />
        )}
        </>
        )}

        {/* 3. REGION 3: LIBRARY PANE */}
        <div id="library-pane" className="library-pane w-full min-w-0 p-2 pt-1 flex flex-col" style={workspaceMode === 'automix' && !isLibraryMaximized ? { display: 'none' } : undefined}>
          <LibraryManager
            tracks={tracks}
            playlists={shownPlaylists}
            activePlaylistId={activePlaylistId}
            onSelectPlaylist={setActivePlaylistId}
            onCreatePlaylist={handleCreatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onRenamePlaylist={handleRenamePlaylist}
            onMovePlaylist={handleMovePlaylist}
            onShiftPlaylist={handleShiftPlaylist}
            onAddToCrate={handleAddToCrate}
            onRemoveFromCrate={handleRemoveFromCrate}
            onRemoveTracks={handleRemoveTracks}
            onLoadTrackToDeck={handleLoadTrackToDeck}
            onAddTracksFromFiles={handleAddTracksFromFiles}
            deckACamelotKey={deckA.camelotKey}
            deckBCamelotKey={deckB.camelotKey}
            deckATrackId={deckA.track?.id}
            deckBTrackId={deckB.track?.id}
            deckABpm={deckA.bpm}
            deckBBpm={deckB.bpm}
            onAnalyzeLibrary={handleAnalyzeLibrary}
            onExportLibrary={handleExportLibrary}
            onImportLibrary={handleImportLibrary}
            onUpdateTrack={handleUpdateTrack}
          onReanalyzeTrack={handleReanalyzeTrack}
            onRemoveTrack={handleRemoveTrack}
            onDropOnCrate={(playlistId, trackId) => {
              const track = tracks.find((t) => t.id === trackId);
              if (track) addToCrate({ id: playlistId }, track);
            }}
            droppedLoad={droppedLoad}
            automixState={miniAutomixState}
            onMiniPause={handleMiniPause}
            onMiniResume={handleMiniResume}
            onMiniSkip={handleMiniSkip}
            onMiniStop={handleStopAndReturn}
            onMiniTransitionModeChange={handleMiniTransitionModeChange}
            showAutomixControl={showMiniController}
            onToggleAutomixControl={() => setShowMiniController((prev) => !prev)}
            isFourDeck={workspaceMode === 'four-deck' || (isLibraryMaximized && workspaceMode !== 'automix')}
            openQueue={workspaceMode === 'automix' && isLibraryMaximized}
            automixQueue={automixHook.queue}
            onEnqueueAutomix={(track) => automixHook.enqueue(track)}
            onEnqueueNextAutomix={(track) => automixHook.enqueueNext(track)}
            onRemoveFromAutomixQueue={(trackId) => automixHook.removeFromQueue(trackId)}
            onReorderAutomixQueue={(newQueue) => automixHook.engine.setQueue(newQueue)}
            onClearAutomixQueue={() => automixHook.clearQueue()}
            onShuffleAutomixQueue={() => automixHook.shuffleQueue()}
            onStartAutomix={handleTriggerAutomix}
            activePlayingTrack={deckA.isPlaying ? deckA.track : deckB.isPlaying ? deckB.track : (deckA.track || deckB.track)}
            isLibraryMaximized={isLibraryMaximized}
            onToggleLibraryMaximize={() => setIsLibraryMaximized((prev) => !prev)}
          />
        </div>
      </div>

      <QuickStart />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={closeSettings}
        page={settingsPage}
        onPage={setSettingsPage}
        midi={midi}
        automixConfig={automixHook.config}
        onAutomixChange={handleAutomixSetting}
        onResetLayout={() => {
          localStorage.removeItem('lazzydj.heightBeforeFour');
          heightBeforeFour.current = null;
          updateDeckHeight(Math.round((splitContainerRef.current?.clientHeight ?? 700) * 0.44));
        }}
      />

    </div>
  );
}
