import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AlertTriangle, X, Radio, Layers, Volume2, Square, Disc3 } from 'lucide-react';
import { DeckState, Track, Playlist, AutoMixConfig, AudioEngineStats, WorkspaceMode } from './types';
import { audioEngine } from './audio/audioEngine';
import { fileSignature, loadStoredTracks, saveStoredTrack, updateStoredTrack, removeStoredTrack } from './utils/libraryStore';
import { canLoadAudio, ensureAudio, forgetAudio, holdAudio, markStored } from './audio/audioCache';
import { ImportItem, TRACK_DRAG_TYPE, isAudioFile, itemsFromDrop, toImportItems } from './utils/importFiles';
import { FitPane } from './components/FitPane';
import { getInitialDemoTracks } from './audio/synthesizer';
import { TitleBar } from './components/TitleBar';
import { WaveformDisplay } from './components/WaveformDisplay';
import { Deck } from './components/Deck';
import { MixerSection } from './components/MixerSection';
import { LibraryManager } from './components/LibraryManager';
import { MiniTransitionMode, MiniAutomixState } from './components/MiniController';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { generateSmartRandomQueue } from './utils/smartAutomixQueue';
import { useAutomix } from './hooks/useAutomix';
import { useMidiController } from './hooks/useMidiController';
import { MidiModal } from './components/MidiModal';
import { AutomixPanel } from './components/AutomixPanel';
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

// Keeps what is on screen in step with what the audio engine is really doing
function mirrorDeck(
  prev: DeckState,
  deckId: 'A' | 'B' | 'C' | 'D',
  currentTime: number,
  vuMeter: { left: number; right: number }
): DeckState {
  const live = audioEngine.getDeck(deckId);
  if (!live) return prev;
  const next = { ...prev, currentTime, vuMeter, isPlaying: live.isPlaying };
  const track = live.track;
  if (!track) return next;
  const rate = live.playbackRate * live.timeStretchRatio;
  next.bpm = track.bpm * rate;
  next.tempoPitch = (rate - 1) * 100;
  if (prev.track?.id === track.id) return next;
  return {
    ...next,
    track,
    duration: track.duration,
    originalBpm: track.bpm,
    key: track.key,
    camelotKey: track.camelotKey,
    originalKey: track.key,
    cuePoint: 0,
    hotCues: [null, null, null, null],
    loopActive: false,
    syncActive: false,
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
  const [activePlaylistId, setActivePlaylistId] = useState('pl-all');
  const [lastCloudSync, setLastCloudSync] = useState<string | null>(null);
  const [isWaveformVisible, setIsWaveformVisible] = useState(true);

  // Workspace Mode (2 Deck, 4 Deck, Automix)
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('two-deck');
  const [automixNotice, setAutomixNotice] = useState<string | null>(null);
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);
  const knownFilesRef = useRef(new Map<string, Track>());
  const restoreRef = useRef<Promise<void> | null>(null);
  const [libraryReady, setLibraryReady] = useState(false);
  const deckRequestRef = useRef<Record<string, number>>({});
  const [droppedLoad, setDroppedLoad] = useState<{ deckId: 'A' | 'B' | 'C' | 'D'; track: Track; n: number } | null>(null);
  const [isMidiModalOpen, setIsMidiModalOpen] = useState(false);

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

  // Initialize engine & load studio demo tracks
  useEffect(() => {
    audioEngine.init();
    const ctx = audioEngine.getContext();
    const demoTracks = getInitialDemoTracks(ctx);

    setTracks(demoTracks);

    const initialPlaylists: Playlist[] = [
      { id: 'pl-all', name: 'All Audio', tracks: demoTracks, iconType: 'all' },
      { id: 'pl-main', name: 'Main Stage Tech', tracks: [demoTracks[0], demoTracks[1], demoTracks[2]], color: '#06b6d4' },
      { id: 'pl-smart-house', name: '⚡ House & Electro (124-128)', tracks: demoTracks.filter(t => t.bpm >= 124 && t.bpm <= 128), iconType: 'smart' },
      { id: 'pl-smart-melodic', name: '⚡ Camelot Keys (8A / 8B)', tracks: demoTracks.filter(t => t.camelotKey.includes('8')), iconType: 'smart' },
      { id: 'pl-dnb', name: 'Fast Bass & DnB', tracks: [demoTracks[4], demoTracks[3]], color: '#ec4899' },
      { id: 'pl-local', name: 'Hard Drive Imported', tracks: [], color: '#f59e0b' },
    ];
    setPlaylists(initialPlaylists);

    // Pre-load Decks A, B, C, D
    const trackA = demoTracks[0];
    const trackB = demoTracks[1];
    const trackC = demoTracks[2] || demoTracks[0];
    const trackD = demoTracks[3] || demoTracks[1];

    audioEngine.loadTrack('A', trackA);
    audioEngine.loadTrack('B', trackB);
    audioEngine.loadTrack('C', trackC);
    audioEngine.loadTrack('D', trackD);

    setDeckA((prev) => ({
      ...prev,
      track: trackA,
      duration: trackA.duration,
      bpm: trackA.bpm,
      originalBpm: trackA.bpm,
      key: trackA.key,
      camelotKey: trackA.camelotKey,
      originalKey: trackA.key,
    }));

    setDeckB((prev) => ({
      ...prev,
      track: trackB,
      duration: trackB.duration,
      bpm: trackB.bpm,
      originalBpm: trackB.bpm,
      key: trackB.key,
      camelotKey: trackB.camelotKey,
      originalKey: trackB.key,
    }));

    setDeckC((prev) => ({
      ...prev,
      track: trackC,
      duration: trackC.duration,
      bpm: trackC.bpm,
      originalBpm: trackC.bpm,
      key: trackC.key,
      camelotKey: trackC.camelotKey,
      originalKey: trackC.key,
    }));

    setDeckD((prev) => ({
      ...prev,
      track: trackD,
      duration: trackD.duration,
      bpm: trackD.bpm,
      originalBpm: trackD.bpm,
      key: trackD.key,
      camelotKey: trackD.camelotKey,
      originalKey: trackD.key,
    }));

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
      // 1. Deck A
      const timeA = audioEngine.getCurrentTime('A');
      const vuA = audioEngine.getDeckVu('A');
      setDeckA((prev) => {
        let loopTime = timeA;
        if (prev.loopActive && prev.loopEnd > prev.loopStart) {
          if (timeA >= prev.loopEnd) {
            audioEngine.seek('A', prev.loopStart);
            loopTime = prev.loopStart;
          }
        }
        return mirrorDeck(prev, 'A', loopTime, vuA);
      });

      // 2. Deck B
      const timeB = audioEngine.getCurrentTime('B');
      const vuB = audioEngine.getDeckVu('B');
      setDeckB((prev) => {
        let loopTime = timeB;
        if (prev.loopActive && prev.loopEnd > prev.loopStart) {
          if (timeB >= prev.loopEnd) {
            audioEngine.seek('B', prev.loopStart);
            loopTime = prev.loopStart;
          }
        }
        return mirrorDeck(prev, 'B', loopTime, vuB);
      });

      // 3. Deck C
      const timeC = audioEngine.getCurrentTime('C');
      const vuC = audioEngine.getDeckVu('C');
      setDeckC((prev) => {
        let loopTime = timeC;
        if (prev.loopActive && prev.loopEnd > prev.loopStart) {
          if (timeC >= prev.loopEnd) {
            audioEngine.seek('C', prev.loopStart);
            loopTime = prev.loopStart;
          }
        }
        return mirrorDeck(prev, 'C', loopTime, vuC);
      });

      // 4. Deck D
      const timeD = audioEngine.getCurrentTime('D');
      const vuD = audioEngine.getDeckVu('D');
      setDeckD((prev) => {
        let loopTime = timeD;
        if (prev.loopActive && prev.loopEnd > prev.loopStart) {
          if (timeD >= prev.loopEnd) {
            audioEngine.seek('D', prev.loopStart);
            loopTime = prev.loopStart;
          }
        }
        return mirrorDeck(prev, 'D', loopTime, vuD);
      });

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

  const handleCue = useCallback((deckId: 'A' | 'B' | 'C' | 'D') => {
    const deck = getDeckState(deckId);

    if (deck.isPlaying) {
      audioEngine.pause(deckId);
      audioEngine.seek(deckId, deck.cuePoint);
      setDeckState(deckId, (d) => ({ ...d, isPlaying: false, currentTime: d.cuePoint }));
    } else {
      audioEngine.seek(deckId, deck.cuePoint);
      setDeckState(deckId, (d) => ({ ...d, currentTime: d.cuePoint }));
    }
  }, [getDeckState, setDeckState]);

  const handleSync = useCallback((deckId: 'A' | 'B' | 'C' | 'D') => {
    // Determine master deck to sync to (Deck A or Deck B)
    const masterDeck = deckId === 'A' ? deckB : deckA;
    if (!masterDeck.track) return;

    const targetBpm = masterDeck.bpm;
    const targetKey = masterDeck.key;
    const targetCamelot = masterDeck.camelotKey;

    const currentDeck = getDeckState(deckId);
    const rate = targetBpm / (currentDeck.originalBpm || currentDeck.bpm);
    audioEngine.setPlaybackRate(deckId, rate);

    setDeckState(deckId, (d) => ({
      ...d,
      syncActive: !d.syncActive,
      bpm: targetBpm,
      tempoPitch: ((targetBpm - d.originalBpm) / d.originalBpm) * 100,
      key: targetKey,
      camelotKey: targetCamelot,
    }));
  }, [deckA, deckB, getDeckState, setDeckState]);

  const handlePitchChange = useCallback((deckId: 'A' | 'B' | 'C' | 'D', pitchPercent: number) => {
    const rate = 1 + pitchPercent / 100;
    audioEngine.setPlaybackRate(deckId, rate);

    setDeckState(deckId, (d) => ({
      ...d,
      tempoPitch: pitchPercent,
      bpm: d.originalBpm * rate,
    }));
  }, [setDeckState]);

  const handlePitchNudge = useCallback((deckId: 'A' | 'B' | 'C' | 'D', amount: number) => {
    const deck = getDeckState(deckId);
    const newPitch = Math.max(-16, Math.min(16, deck.tempoPitch + amount));
    handlePitchChange(deckId, newPitch);
  }, [getDeckState, handlePitchChange]);

  const handleKeyLockToggle = useCallback((deckId: 'A' | 'B' | 'C' | 'D') => {
    setDeckState(deckId, (d) => {
      const next = !d.keyLock;
      audioEngine.setKeyLock(deckId, next);
      return { ...d, keyLock: next };
    });
  }, [setDeckState]);

  const handleSetHotCue = useCallback((deckId: 'A' | 'B' | 'C' | 'D', index: number) => {
    const deck = getDeckState(deckId);
    const newCues = [...deck.hotCues];
    newCues[index] = deck.currentTime;
    setDeckState(deckId, (d) => ({ ...d, hotCues: newCues }));
  }, [getDeckState, setDeckState]);

  const handleJumpHotCue = useCallback((deckId: 'A' | 'B' | 'C' | 'D', index: number) => {
    const deck = getDeckState(deckId);
    const targetTime = deck.hotCues[index];
    if (targetTime !== null && targetTime !== undefined) {
      audioEngine.seek(deckId, targetTime);
      setDeckState(deckId, (d) => ({ ...d, currentTime: targetTime }));
    }
  }, [getDeckState, setDeckState]);

  const handleToggleLoop = useCallback((deckId: 'A' | 'B' | 'C' | 'D') => {
    const deck = getDeckState(deckId);
    const current = deck.currentTime;
    const beatSec = 60 / (deck.bpm || 120);
    const loopDur = deck.loopLength * beatSec;

    setDeckState(deckId, (d) => ({
      ...d,
      loopActive: !d.loopActive,
      loopStart: !d.loopActive ? current : 0,
      loopEnd: !d.loopActive ? current + loopDur : 0,
    }));
  }, [getDeckState, setDeckState]);

  const handleSetLoopLength = useCallback((deckId: 'A' | 'B' | 'C' | 'D', beats: number) => {
    const deck = getDeckState(deckId);
    const current = deck.currentTime;
    const beatSec = 60 / (deck.bpm || 120);
    const loopDur = beats * beatSec;

    setDeckState(deckId, (d) => ({
      ...d,
      loopLength: beats,
      loopActive: true,
      loopStart: current,
      loopEnd: current + loopDur,
    }));
  }, [getDeckState, setDeckState]);

  const handleStemChange = useCallback((deckId: 'A' | 'B' | 'C' | 'D', stem: 'drums' | 'bass' | 'vocals', val: number) => {
    const deck = getDeckState(deckId);
    const newStems = { ...deck.stems, [stem]: val };
    audioEngine.setStemLevels(deckId, newStems);
    setDeckState(deckId, (d) => ({ ...d, stems: newStems }));
  }, [getDeckState, setDeckState]);

  const handleStemMuteToggle = useCallback((deckId: 'A' | 'B' | 'C' | 'D', stem: 'drums' | 'bass' | 'vocals') => {
    const deck = getDeckState(deckId);
    const muteKey = `${stem}Mute` as 'drumsMute' | 'bassMute' | 'vocalsMute';
    const newStems = { ...deck.stems, [muteKey]: !deck.stems[muteKey] };
    audioEngine.setStemLevels(deckId, newStems);
    setDeckState(deckId, (d) => ({ ...d, stems: newStems }));
  }, [getDeckState, setDeckState]);

  const handleStemSoloToggle = useCallback((deckId: 'A' | 'B' | 'C' | 'D', stem: 'drums' | 'bass' | 'vocals') => {
    const deck = getDeckState(deckId);
    const soloKey = `${stem}Solo` as 'drumsSolo' | 'bassSolo' | 'vocalsSolo';
    const newStems = { ...deck.stems, [soloKey]: !deck.stems[soloKey] };
    audioEngine.setStemLevels(deckId, newStems);
    setDeckState(deckId, (d) => ({ ...d, stems: newStems }));
  }, [getDeckState, setDeckState]);

  const handleEqChange = useCallback((deckId: 'A' | 'B' | 'C' | 'D', band: 'high' | 'mid' | 'low', val: number) => {
    const d = getDeckState(deckId);
    const high = band === 'high' ? val : d.eqHigh;
    const mid = band === 'mid' ? val : d.eqMid;
    const low = band === 'low' ? val : d.eqLow;

    audioEngine.setEq(deckId, high, mid, low);
    setDeckState(deckId, (prev) => ({ ...prev, eqHigh: high, eqMid: mid, eqLow: low }));
  }, [getDeckState, setDeckState]);

  const handleFilterChange = useCallback((deckId: 'A' | 'B' | 'C' | 'D', val: number) => {
    audioEngine.setFilter(deckId, val);
    setDeckState(deckId, (d) => ({ ...d, filter: val }));
  }, [setDeckState]);

  const handleScrub = useCallback((deckId: 'A' | 'B' | 'C' | 'D', deltaTime: number) => {
    const current = audioEngine.getCurrentTime(deckId);
    const newTime = Math.max(0, current + deltaTime);
    audioEngine.seek(deckId, newTime);
  }, []);

  const handleVolumeChange = useCallback((deckId: 'A' | 'B' | 'C' | 'D', val: number) => {
    audioEngine.setVolume(deckId, val);
    setDeckState(deckId, (d) => ({ ...d, volume: val }));
  }, [setDeckState]);

  const handleGainChange = useCallback((deckId: 'A' | 'B' | 'C' | 'D', val: number) => {
    setDeckState(deckId, (d) => ({ ...d, gain: val }));
  }, [setDeckState]);

  // Automix controls: everything goes through the single AutomixEngine
  const startAutomixSession = useCallback(() => {
    const engine = automixHook.engine;
    if (engine.isRunning()) return true;
    const playlist = playlists.find((p) => p.id === activePlaylistId) || playlists[0];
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
  }, [playlists, activePlaylistId, tracks, deckA.isPlaying, deckA.track, deckB.isPlaying, deckB.track, automixHook]);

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

  // Library & File System Operations
  const commitToDeck = useCallback((deckId: 'A' | 'B' | 'C' | 'D', track: Track) => {
    audioEngine.loadTrack(deckId, track);
    setDeckState(deckId, (d) => ({
      ...d,
      track,
      duration: track.duration,
      bpm: track.bpm,
      originalBpm: track.bpm,
      key: track.key,
      camelotKey: track.camelotKey,
      originalKey: track.key,
      currentTime: 0,
      isPlaying: false,
    }));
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
        const crates: Array<{ id: string; name: string; color?: string; iconType?: Playlist['iconType']; trackIds: string[] }> =
          JSON.parse(localStorage.getItem('lazzydj.crates') || '[]');
        setPlaylists((prev) => {
          const all = prev.find((p) => p.id === 'pl-all')?.tracks ?? [];
          const byId = new Map(all.map((t) => [t.id, t]));
          return [
            ...prev.filter((p) => !crates.some((c) => c.id === p.id)),
            ...crates.map(({ trackIds, ...crate }) => ({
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
      .map(({ id, name, color, iconType, tracks: songs }) => ({ id, name, color, iconType, trackIds: songs.map((t) => t.id) }));
    localStorage.setItem('lazzydj.crates', JSON.stringify(crates));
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
      if (crate.tracks.some((t) => t.id === track.id)) return prev;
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

  const handleRemoveTrack = useCallback(async (track: Track) => {
    if (!window.confirm(`Remove "${track.title}" from your library? The original file is not deleted.`)) return;
    try {
      await removeStoredTrack(track.id);
    } catch (err) {
      console.error('Could not remove the saved song:', err);
      setLibraryNotice('That song could not be removed.');
      return;
    }
    for (const [sig, known] of knownFilesRef.current) if (known.id === track.id) knownFilesRef.current.delete(sig);
    forgetAudio(track.id);
    automixHook.engine.removeFromQueue(track.id);
    setTracks((prev) => prev.filter((t) => t.id !== track.id));
    setPlaylists((prev) => prev.map((pl) => ({ ...pl, tracks: pl.tracks.filter((t) => t.id !== track.id) })));
  }, [automixHook.engine]);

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

  const handleCreatePlaylist = useCallback((name: string, isSmart?: boolean) => {
    const newPl: Playlist = {
      id: `pl-${isSmart ? 'smart-' : 'custom-'}${Date.now()}`,
      name,
      tracks: isSmart ? tracks.filter(t => t.bpm >= 124 && t.bpm <= 128) : [],
      isCustom: true,
      iconType: isSmart ? 'smart' : 'crate',
      color: isSmart ? '#f59e0b' : '#06b6d4',
    };
    setPlaylists((prev) => [...prev, newPl]);
    setActivePlaylistId(newPl.id);
  }, [tracks]);

  const handleDeletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
    setActivePlaylistId('pl-all');
  }, []);

  const handleUpdateTrack = useCallback((updatedTrack: Track) => {
    holdAudio(updatedTrack);
    updateStoredTrack(updatedTrack).catch((err) => console.error('Could not save track changes:', err));
    setTracks((prev) => prev.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)));
    setPlaylists((prev) =>
      prev.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)),
      }))
    );
  }, []);

  const handleCloudSync = useCallback(() => {
    setLastCloudSync(new Date().toLocaleTimeString());
    try {
      localStorage.setItem('lazzydj_playlists', JSON.stringify(playlists.map(p => ({ id: p.id, name: p.name }))));
    } catch {
      // ignore
    }
  }, [playlists]);

  const handleExportLibrary = useCallback(() => {
    const data = {
      version: '2.0',
      exportedAt: new Date().toISOString(),
      playlists,
      tracksCount: tracks.length,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LazzyDJ_Library_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [playlists, tracks.length]);

  const handleImportLibrary = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        if (json.playlists) {
          alert(`Successfully imported backup containing ${json.playlists.length} playlists.`);
        }
      } catch {
        alert('Invalid JSON playlist file.');
      }
    };
    reader.readAsText(file);
  }, []);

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
  });

  // Workspace Mode Selector Handler (2 Deck, 4 Deck, Automix)
  // Ensures Automix is strictly and idempotently stopped when leaving Automix mode
  const handleSelectWorkspaceMode = useCallback(
    (mode: WorkspaceMode) => {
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

  // Global Automix keyboard shortcuts
  useKeyboardShortcuts(
    {
      onTogglePlayPause: () => {
        if (miniAutomixState.isActive && !miniAutomixState.isPaused) handleMiniPause();
        else handleMiniResume();
      },
      onSkipNext: handleMiniSkip,
      onSelectMode: (index) => {
        const modes: MiniTransitionMode[] = ['Smooth', 'Cut', 'Mashup', 'Echo'];
        if (index >= 0 && index < modes.length) {
          handleMiniTransitionModeChange(modes[index]);
        }
      },
      onToggleMiniController: () => setShowMiniController((prev) => !prev),
    },
    { enabled: true }
  );

  const {
    containerRef: splitContainerRef,
    deckHeight,
    maxDeckHeight,
    minDeckHeight,
    isDragging: isSplitterDragging,
    setIsDragging: setIsSplitterDragging,
    updateDeckHeight,
  } = useWorkspaceSplitter({ minLibraryHeight: 300, splitterHeight: 40 });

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
          onOpenMidiModal={() => setIsMidiModalOpen(true)}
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
        <WaveformDisplay
          deckA={deckA}
          deckB={deckB}
          automix={automix}
          onSeekDeckA={(t) => audioEngine.seek('A', t)}
          onSeekDeckB={(t) => audioEngine.seek('B', t)}
          isVisible={isWaveformVisible}
          onToggleVisible={() => setIsWaveformVisible((prev) => !prev)}
        />
      </header>

      {/* 2. REGION 2 & 3: BOUNDED RESIZABLE WORKSPACE SPLIT (Decks + Handle + Library) */}
      <div ref={splitContainerRef} className="app-workspace-split w-full flex flex-col">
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
        {isLibraryMaximized ? (
          /* Compact Mini Bar when Library is Maximized */
          <div className="bg-[#0b0e14] border border-slate-800 rounded-md px-3 py-1.5 flex items-center justify-between text-xs shrink-0 font-mono text-slate-300">
            <div className="flex items-center gap-4 flex-wrap">
              <span className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                LIBRARY MAXIMIZED
              </span>
              <div className="flex items-center gap-2">
                <span className="text-cyan-400 font-bold text-[11px]">DECK 1 (A):</span>
                <span className="text-slate-200 truncate max-w-[140px] font-sans">{deckA.track ? deckA.track.title : 'Empty'}</span>
                <span className="text-[11px] text-cyan-300 font-mono">({deckA.bpm.toFixed(1)} BPM)</span>
                {deckA.isPlaying && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />}
              </div>
              <span className="text-slate-700 hidden sm:inline">|</span>
              <div className="flex items-center gap-2">
                <span className="text-orange-400 font-bold text-[11px]">DECK 2 (B):</span>
                <span className="text-slate-200 truncate max-w-[140px] font-sans">{deckB.track ? deckB.track.title : 'Empty'}</span>
                <span className="text-[11px] text-orange-300 font-mono">({deckB.bpm.toFixed(1)} BPM)</span>
                {deckB.isPlaying && <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-ping" />}
              </div>
            </div>
            <button
              onClick={() => setIsLibraryMaximized(false)}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-[11px] transition-colors cursor-pointer"
            >
              Restore Decks & Mixer
            </button>
          </div>
        ) : workspaceMode === 'automix' ? (
          /* AUTOMIX DEDICATED WORKSPACE */
          <div className="flex flex-col xl:flex-row gap-2 items-stretch shrink-0">
            <div className="flex-1 flex flex-col gap-2">
              <AutomixPanel
                availableTracks={tracks}
                currentTrack={deckA.isPlaying ? deckA.track : deckB.isPlaying ? deckB.track : deckA.track}
                onClose={() => handleSelectWorkspaceMode('two-deck')}
                className="w-full"
              />
            </div>
            {/* Live Dual Deck Monitoring next to Automix Panel */}
            <div className="w-full xl:w-96 flex flex-col gap-2 shrink-0">
              <div className="p-2.5 bg-[#10131b] border border-slate-800 rounded-lg flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-300 border-b border-slate-800 pb-1">
                  <span>LIVE DECK MONITOR</span>
                  <span className="text-[10px] text-emerald-400 font-mono">AUTOMIX CONTROLLED</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 bg-[#0c0f16] border border-cyan-500/30 rounded flex flex-col gap-1">
                    <span className="text-[10px] font-black text-cyan-400">DECK 1 (A)</span>
                    <span className="text-xs font-bold text-white truncate">{deckA.track?.title || 'No Track'}</span>
                    <span className="text-[10px] text-slate-400">{deckA.bpm.toFixed(1)} BPM</span>
                  </div>
                  <div className="p-2 bg-[#0c0f16] border border-orange-500/30 rounded flex flex-col gap-1">
                    <span className="text-[10px] font-black text-orange-400">DECK 2 (B)</span>
                    <span className="text-xs font-bold text-white truncate">{deckB.track?.title || 'No Track'}</span>
                    <span className="text-[10px] text-slate-400">{deckB.bpm.toFixed(1)} BPM</span>
                  </div>
                </div>
                <button
                  onClick={handleStopAndReturn}
                  className="w-full py-1.5 bg-rose-950/80 hover:bg-rose-900 border border-rose-700 text-rose-200 text-xs font-bold rounded flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>STOP AUTOMIX & RETURN TO MANUAL</span>
                </button>
              </div>
            </div>
          </div>
        ) : workspaceMode === 'four-deck' ? (
          /* 4-DECK WORKSPACE: DECK C + DECK A + 4-CHANNEL MIXER + DECK B + DECK D */
          <div className="flex flex-col 2xl:flex-row gap-2 items-stretch shrink-0">
            {/* Left Decks: Deck C (Top/Outer) + Deck A (Bottom/Inner) */}
            <div className="flex-1 flex flex-col lg:flex-row gap-2 min-w-0">
              {/* Deck C (Emerald Theme) */}
              <Deck
                deck={deckC}
                otherDeck={deckA}
                onPlayPause={() => handlePlayPause('C')}
                onCue={() => handleCue('C')}
                onSync={() => handleSync('C')}
                onPitchChange={(val) => handlePitchChange('C', val)}
                onPitchNudge={(amt) => handlePitchNudge('C', amt)}
                onKeyLockToggle={() => handleKeyLockToggle('C')}
                onSetHotCue={(idx) => handleSetHotCue('C', idx)}
                onJumpHotCue={(idx) => handleJumpHotCue('C', idx)}
                onToggleLoop={() => handleToggleLoop('C')}
                onSetLoopLength={(beats) => handleSetLoopLength('C', beats)}
                onStemChange={(stem, val) => handleStemChange('C', stem, val)}
                onStemMuteToggle={(stem) => handleStemMuteToggle('C', stem)}
                onStemSoloToggle={(stem) => handleStemSoloToggle('C', stem)}
                onEqChange={(band, val) => handleEqChange('C', band, val)}
                onFilterChange={(val) => handleFilterChange('C', val)}
                onVolumeChange={(val) => handleVolumeChange('C', val)}
                onGainChange={(val) => handleGainChange('C', val)}
                onScrub={(dt) => handleScrub('C', dt)}
              />

              {/* Deck A (Cyan Theme) */}
              <Deck
                deck={deckA}
                otherDeck={deckB}
                onPlayPause={() => handlePlayPause('A')}
                onCue={() => handleCue('A')}
                onSync={() => handleSync('A')}
                onPitchChange={(val) => handlePitchChange('A', val)}
                onPitchNudge={(amt) => handlePitchNudge('A', amt)}
                onKeyLockToggle={() => handleKeyLockToggle('A')}
                onSetHotCue={(idx) => handleSetHotCue('A', idx)}
                onJumpHotCue={(idx) => handleJumpHotCue('A', idx)}
                onToggleLoop={() => handleToggleLoop('A')}
                onSetLoopLength={(beats) => handleSetLoopLength('A', beats)}
                onStemChange={(stem, val) => handleStemChange('A', stem, val)}
                onStemMuteToggle={(stem) => handleStemMuteToggle('A', stem)}
                onStemSoloToggle={(stem) => handleStemSoloToggle('A', stem)}
                onEqChange={(band, val) => handleEqChange('A', band, val)}
                onFilterChange={(val) => handleFilterChange('A', val)}
                onVolumeChange={(val) => handleVolumeChange('A', val)}
                onGainChange={(val) => handleGainChange('A', val)}
                onScrub={(dt) => handleScrub('A', dt)}
              />
            </div>

            {/* Central 4-Channel DJ Mixer & Automix Hub */}
            <MixerSection
              deckA={deckA}
              deckB={deckB}
              deckC={deckC}
              deckD={deckD}
              isFourDeck={true}
              crossfader={crossfader}
              onCrossfaderChange={setCrossfader}
              automix={automix}
              onTriggerAutomixTransition={handleTriggerAutomix}
              onCancelAutomixTransition={handleCancelAutomix}
              onEqChange={(deckId, band, val) => handleEqChange(deckId, band, val)}
              onFilterChange={(deckId, val) => handleFilterChange(deckId, val)}
              onGainChange={(deckId, val) => handleGainChange(deckId, val)}
              onVolumeChange={(deckId, val) => handleVolumeChange(deckId, val)}
              onSeekDeckA={(t) => audioEngine.seek('A', t)}
              onSeekDeckB={(t) => audioEngine.seek('B', t)}
              onSeekDeckC={(t) => audioEngine.seek('C', t)}
              onSeekDeckD={(t) => audioEngine.seek('D', t)}
              onStemMuteToggle={(deckId, stem) => handleStemMuteToggle(deckId, stem)}
              onStemSoloToggle={(deckId, stem) => handleStemSoloToggle(deckId, stem)}
              crossfaderAssign={crossfaderAssign}
              onCrossfaderAssignChange={handleCrossfaderAssignChange}
              masterVolume={masterVolume}
              onMasterVolumeChange={setMasterVolume}
              masterVu={masterVu}
              onCloneDeck={(from, to) => {
                const srcDeck = getDeckState(from);
                if (!srcDeck.track) return;
                handleLoadTrackToDeck(to, srcDeck.track);
                audioEngine.seek(to, srcDeck.currentTime);
              }}
            />

            {/* Right Decks: Deck B (Inner) + Deck D (Purple Theme Outer) */}
            <div className="flex-1 flex flex-col lg:flex-row gap-2 min-w-0">
              {/* Deck B (Orange Theme) */}
              <Deck
                deck={deckB}
                otherDeck={deckA}
                onPlayPause={() => handlePlayPause('B')}
                onCue={() => handleCue('B')}
                onSync={() => handleSync('B')}
                onPitchChange={(val) => handlePitchChange('B', val)}
                onPitchNudge={(amt) => handlePitchNudge('B', amt)}
                onKeyLockToggle={() => handleKeyLockToggle('B')}
                onSetHotCue={(idx) => handleSetHotCue('B', idx)}
                onJumpHotCue={(idx) => handleJumpHotCue('B', idx)}
                onToggleLoop={() => handleToggleLoop('B')}
                onSetLoopLength={(beats) => handleSetLoopLength('B', beats)}
                onStemChange={(stem, val) => handleStemChange('B', stem, val)}
                onStemMuteToggle={(stem) => handleStemMuteToggle('B', stem)}
                onStemSoloToggle={(stem) => handleStemSoloToggle('B', stem)}
                onEqChange={(band, val) => handleEqChange('B', band, val)}
                onFilterChange={(val) => handleFilterChange('B', val)}
                onVolumeChange={(val) => handleVolumeChange('B', val)}
                onGainChange={(val) => handleGainChange('B', val)}
                onScrub={(dt) => handleScrub('B', dt)}
              />

              {/* Deck D (Purple Theme) */}
              <Deck
                deck={deckD}
                otherDeck={deckB}
                onPlayPause={() => handlePlayPause('D')}
                onCue={() => handleCue('D')}
                onSync={() => handleSync('D')}
                onPitchChange={(val) => handlePitchChange('D', val)}
                onPitchNudge={(amt) => handlePitchNudge('D', amt)}
                onKeyLockToggle={() => handleKeyLockToggle('D')}
                onSetHotCue={(idx) => handleSetHotCue('D', idx)}
                onJumpHotCue={(idx) => handleJumpHotCue('D', idx)}
                onToggleLoop={() => handleToggleLoop('D')}
                onSetLoopLength={(beats) => handleSetLoopLength('D', beats)}
                onStemChange={(stem, val) => handleStemChange('D', stem, val)}
                onStemMuteToggle={(stem) => handleStemMuteToggle('D', stem)}
                onStemSoloToggle={(stem) => handleStemSoloToggle('D', stem)}
                onEqChange={(band, val) => handleEqChange('D', band, val)}
                onFilterChange={(val) => handleFilterChange('D', val)}
                onVolumeChange={(val) => handleVolumeChange('D', val)}
                onGainChange={(val) => handleGainChange('D', val)}
                onScrub={(dt) => handleScrub('D', dt)}
              />
            </div>
          </div>
        ) : (
          /* STANDARD 2-DECK WORKSPACE: DECK A + CENTRAL MIXER + DECK B */
          <div className="flex flex-col lg:flex-row gap-2 items-stretch shrink-0">
            {/* Deck A (Cyan Theme) */}
            <Deck
              deck={deckA}
              otherDeck={deckB}
              onPlayPause={() => handlePlayPause('A')}
              onCue={() => handleCue('A')}
              onSync={() => handleSync('A')}
              onPitchChange={(val) => handlePitchChange('A', val)}
              onPitchNudge={(amt) => handlePitchNudge('A', amt)}
              onKeyLockToggle={() => handleKeyLockToggle('A')}
              onSetHotCue={(idx) => handleSetHotCue('A', idx)}
              onJumpHotCue={(idx) => handleJumpHotCue('A', idx)}
              onToggleLoop={() => handleToggleLoop('A')}
              onSetLoopLength={(beats) => handleSetLoopLength('A', beats)}
              onStemChange={(stem, val) => handleStemChange('A', stem, val)}
              onStemMuteToggle={(stem) => handleStemMuteToggle('A', stem)}
              onStemSoloToggle={(stem) => handleStemSoloToggle('A', stem)}
              onEqChange={(band, val) => handleEqChange('A', band, val)}
              onFilterChange={(val) => handleFilterChange('A', val)}
              onVolumeChange={(val) => handleVolumeChange('A', val)}
              onGainChange={(val) => handleGainChange('A', val)}
              onScrub={(dt) => handleScrub('A', dt)}
            />

            {/* Central 2-Channel DJ Mixer Hub */}
            <MixerSection
              deckA={deckA}
              deckB={deckB}
              isFourDeck={false}
              crossfader={crossfader}
              onCrossfaderChange={setCrossfader}
              automix={automix}
              onTriggerAutomixTransition={handleTriggerAutomix}
              onCancelAutomixTransition={handleCancelAutomix}
              onEqChange={(deckId, band, val) => handleEqChange(deckId, band, val)}
              onFilterChange={(deckId, val) => handleFilterChange(deckId, val)}
              onGainChange={(deckId, val) => handleGainChange(deckId, val)}
              onVolumeChange={(deckId, val) => handleVolumeChange(deckId, val)}
              onSeekDeckA={(t) => audioEngine.seek('A', t)}
              onSeekDeckB={(t) => audioEngine.seek('B', t)}
              onStemMuteToggle={(deckId, stem) => handleStemMuteToggle(deckId, stem)}
              onStemSoloToggle={(deckId, stem) => handleStemSoloToggle(deckId, stem)}
              masterVolume={masterVolume}
              onMasterVolumeChange={setMasterVolume}
              masterVu={masterVu}
              onCloneDeck={(from, to) => {
                const srcDeck = from === 'A' ? deckA : deckB;
                if (!srcDeck.track) return;
                handleLoadTrackToDeck(to, srcDeck.track);
                audioEngine.seek(to, srcDeck.currentTime);
              }}
            />

            {/* Deck B (Orange Theme) */}
            <Deck
              deck={deckB}
              otherDeck={deckA}
              onPlayPause={() => handlePlayPause('B')}
              onCue={() => handleCue('B')}
              onSync={() => handleSync('B')}
              onPitchChange={(val) => handlePitchChange('B', val)}
              onPitchNudge={(amt) => handlePitchNudge('B', amt)}
              onKeyLockToggle={() => handleKeyLockToggle('B')}
              onSetHotCue={(idx) => handleSetHotCue('B', idx)}
              onJumpHotCue={(idx) => handleJumpHotCue('B', idx)}
              onToggleLoop={() => handleToggleLoop('B')}
              onSetLoopLength={(beats) => handleSetLoopLength('B', beats)}
              onStemChange={(stem, val) => handleStemChange('B', stem, val)}
              onStemMuteToggle={(stem) => handleStemMuteToggle('B', stem)}
              onStemSoloToggle={(stem) => handleStemSoloToggle('B', stem)}
              onEqChange={(band, val) => handleEqChange('B', band, val)}
              onFilterChange={(val) => handleFilterChange('B', val)}
              onVolumeChange={(val) => handleVolumeChange('B', val)}
              onGainChange={(val) => handleGainChange('B', val)}
              onScrub={(dt) => handleScrub('B', dt)}
            />
          </div>
        )}
        </FitPane>

        {/* RESIZABLE VERTICAL WORKSPACE SPLITTER */}
        <WorkspaceResizeHandle
          deckHeight={deckHeight}
          minDeckHeight={minDeckHeight}
          maxDeckHeight={maxDeckHeight}
          isDragging={isSplitterDragging}
          isLibraryMaximized={isLibraryMaximized}
          onStartDrag={handleSplitterPointerDown}
          onKeyDown={handleSplitterKeyDown}
          onRestore={() => setIsLibraryMaximized(false)}
          trackCount={tracks.length}
          onScrollToDecks={() => updateDeckHeight(maxDeckHeight)}
          onScrollToLibrary={() => updateDeckHeight(minDeckHeight)}
        />

        {/* 3. REGION 3: LIBRARY PANE */}
        <div id="library-pane" className="library-pane w-full min-w-0 p-2 pt-1 flex flex-col">
          <LibraryManager
            tracks={tracks}
            playlists={playlists}
            activePlaylistId={activePlaylistId}
            onSelectPlaylist={setActivePlaylistId}
            onCreatePlaylist={handleCreatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onLoadTrackToDeck={handleLoadTrackToDeck}
            onAddTracksFromFiles={handleAddTracksFromFiles}
            deckACamelotKey={deckA.camelotKey}
            deckBCamelotKey={deckB.camelotKey}
            deckATrackId={deckA.track?.id}
            deckBTrackId={deckB.track?.id}
            deckABpm={deckA.bpm}
            deckBBpm={deckB.bpm}
            onCloudSync={handleCloudSync}
            lastCloudSync={lastCloudSync}
            onExportLibrary={handleExportLibrary}
            onImportLibrary={handleImportLibrary}
            onUpdateTrack={handleUpdateTrack}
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
            isFourDeck={workspaceMode === 'four-deck'}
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

      {/* 5. Web MIDI API Controller Modal & Learning Console */}
      <MidiModal
        isOpen={isMidiModalOpen}
        onClose={() => setIsMidiModalOpen(false)}
        isSupported={midi.isSupported}
        isEnabled={midi.isEnabled}
        devices={midi.devices}
        mappings={midi.mappings}
        activeLearnAction={midi.activeLearnAction}
        lastActivity={midi.lastActivity}
        midiLogs={midi.midiLogs}
        onConnect={midi.connectMidi}
        onStartLearn={midi.startLearn}
        onCancelLearn={midi.cancelLearn}
        onResetMappings={midi.resetMappings}
      />
    </div>
  );
}
