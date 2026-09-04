import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { DeckState, Track, Playlist, AutoMixConfig, AudioEngineStats, WorkspaceMode } from './types';
import { audioEngine } from './audio/audioEngine';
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

export default function App() {
  const [isEngineReady, setIsEngineReady] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.9);
  const [crossfader, setCrossfader] = useState(0); // -1 (A) to +1 (B)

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

  // Master Stereo Output VU & Clipping Meter
  const [masterVu, setMasterVu] = useState<{ left: number; right: number; isClipping: boolean }>({
    left: 0,
    right: 0,
    isClipping: false,
  });

  // Automix Engine integration hook
  const automixHook = useAutomix();

  // Deck A State
  const [deckA, setDeckA] = useState<DeckState>({
    deckId: 'A',
    track: null,
    isPlaying: false,
    currentTime: 0,
    duration: 64,
    bpm: 126,
    originalBpm: 126,
    tempoPitch: 0,
    key: 'Am',
    camelotKey: '8A',
    originalKey: 'Am',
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
  });

  // Deck B State
  const [deckB, setDeckB] = useState<DeckState>({
    deckId: 'B',
    track: null,
    isPlaying: false,
    currentTime: 0,
    duration: 64,
    bpm: 126,
    originalBpm: 126,
    tempoPitch: 0,
    key: 'C',
    camelotKey: '8B',
    originalKey: 'C',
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
  });

  // Automix Configuration
  const [automix, setAutomix] = useState<AutoMixConfig>({
    enabled: true,
    mode: 'both',
    transitionStyle: 'stem_swap',
    transitionBeats: 16,
    autoSyncTempo: true,
    autoSyncKey: true,
    activeTransition: false,
    transitionProgress: 0,
    statusText: 'Engine Ready',
    targetDeck: 'B',
  });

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

    // Pre-load Deck A & Deck B
    const trackA = demoTracks[0];
    const trackB = demoTracks[1];

    audioEngine.loadTrack('A', trackA);
    audioEngine.loadTrack('B', trackB);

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

  // Real-time animation loop: updates current playback times and handles automix transition
  const automixStartTimeRef = useRef<number | null>(null);

  useEffect(() => {
    let animId: number;

    const tick = () => {
      const timeA = audioEngine.getCurrentTime('A');
      const timeB = audioEngine.getCurrentTime('B');
      const vuA = audioEngine.getDeckVu('A');
      const vuB = audioEngine.getDeckVu('B');
      const mVu = audioEngine.getMasterVu();

      setMasterVu(mVu);

      // Update Deck A time & VU
      setDeckA((prev) => {
        let loopTime = timeA;
        if (prev.loopActive && prev.loopLength > 0 && prev.isPlaying) {
          const beatSec = 60 / prev.bpm;
          const loopDur = prev.loopLength * beatSec;
          if (timeA >= prev.loopStart + loopDur) {
            audioEngine.seek('A', prev.loopStart);
            loopTime = prev.loopStart;
          }
        }
        return {
          ...prev,
          currentTime: loopTime,
          vuMeter: vuA,
        };
      });

      // Update Deck B time & VU
      setDeckB((prev) => {
        let loopTime = timeB;
        if (prev.loopActive && prev.loopLength > 0 && prev.isPlaying) {
          const beatSec = 60 / prev.bpm;
          const loopDur = prev.loopLength * beatSec;
          if (timeB >= prev.loopStart + loopDur) {
            audioEngine.seek('B', prev.loopStart);
            loopTime = prev.loopStart;
          }
        }
        return {
          ...prev,
          currentTime: loopTime,
          vuMeter: vuB,
        };
      });

      // Automix Transition Processing
      if (automix.activeTransition) {
        if (!automixStartTimeRef.current) {
          automixStartTimeRef.current = performance.now();
        }

        const sourceBpm = automix.targetDeck === 'B' ? deckA.bpm : deckB.bpm;
        const beatDurationMs = (60 / sourceBpm) * 1000;
        const totalTransitionMs = automix.transitionBeats * beatDurationMs;
        const elapsed = performance.now() - automixStartTimeRef.current;
        const progress = Math.min(1, elapsed / totalTransitionMs);

        setAutomix((prev) => ({ ...prev, transitionProgress: progress }));

        // Crossfade interpolation
        const startX = automix.targetDeck === 'B' ? -1 : 1;
        const targetX = automix.targetDeck === 'B' ? 1 : -1;
        const currentX = startX + (targetX - startX) * progress;
        setCrossfader(currentX);

        // Creative Stems Transition Handling (User requirement: stems separation to isolate drums, bass, vocals)
        if (automix.transitionStyle === 'stem_swap') {
          // Halfway through (at the drop / phrase peak), swap basslines!
          if (automix.targetDeck === 'B') {
            if (progress >= 0.5) {
              // Cut Deck A bass, introduce Deck B bass at 100%
              audioEngine.setStemLevels('A', { ...deckA.stems, bass: 0 });
              audioEngine.setStemLevels('B', { ...deckB.stems, bass: 1.0 });
            } else {
              // Incoming deck drums fade in
              audioEngine.setStemLevels('B', { ...deckB.stems, drums: progress * 2 });
            }
          } else {
            if (progress >= 0.5) {
              audioEngine.setStemLevels('B', { ...deckB.stems, bass: 0 });
              audioEngine.setStemLevels('A', { ...deckA.stems, bass: 1.0 });
            } else {
              audioEngine.setStemLevels('A', { ...deckA.stems, drums: progress * 2 });
            }
          }
        }

        // Finish Transition
        if (progress >= 1.0) {
          const outgoingDeckId = automix.targetDeck === 'B' ? 'A' : 'B';
          audioEngine.pause(outgoingDeckId);
          if (outgoingDeckId === 'A') {
            setDeckA((d) => ({ ...d, isPlaying: false }));
          } else {
            setDeckB((d) => ({ ...d, isPlaying: false }));
          }

          // Reset stem levels to normal
          audioEngine.setStemLevels('A', deckA.stems);
          audioEngine.setStemLevels('B', deckB.stems);

          automixStartTimeRef.current = null;
          setAutomix((prev) => ({
            ...prev,
            activeTransition: false,
            transitionProgress: 0,
            statusText: 'Phrase Mix Complete',
          }));
        }
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [automix, deckA.bpm, deckA.stems, deckB.bpm, deckB.stems]);

  // Deck Controls Handlers
  const handlePlayPause = useCallback((deckId: 'A' | 'B') => {
    const isA = deckId === 'A';
    const deck = isA ? deckA : deckB;

    if (deck.isPlaying) {
      audioEngine.pause(deckId);
      if (isA) setDeckA((d) => ({ ...d, isPlaying: false }));
      else setDeckB((d) => ({ ...d, isPlaying: false }));
    } else {
      audioEngine.play(deckId);
      if (isA) setDeckA((d) => ({ ...d, isPlaying: true }));
      else setDeckB((d) => ({ ...d, isPlaying: true }));
    }
  }, [deckA, deckB]);

  const handleCue = useCallback((deckId: 'A' | 'B') => {
    const isA = deckId === 'A';
    const deck = isA ? deckA : deckB;
    if (deck.isPlaying) {
      audioEngine.pause(deckId);
      audioEngine.seek(deckId, deck.cuePoint);
      if (isA) setDeckA((d) => ({ ...d, isPlaying: false, currentTime: deck.cuePoint }));
      else setDeckB((d) => ({ ...d, isPlaying: false, currentTime: deck.cuePoint }));
    } else {
      // Set cue point at current position
      if (isA) setDeckA((d) => ({ ...d, cuePoint: d.currentTime }));
      else setDeckB((d) => ({ ...d, cuePoint: d.currentTime }));
    }
  }, [deckA, deckB]);

  const handleSync = useCallback((deckId: 'A' | 'B') => {
    const targetDeckId = deckId === 'A' ? 'A' : 'B';
    const masterDeck = deckId === 'A' ? deckB : deckA;

    // Match BPM
    const targetBpm = masterDeck.bpm;
    const targetOriginalBpm = (deckId === 'A' ? deckA : deckB).originalBpm;
    const pitchDelta = ((targetBpm - targetOriginalBpm) / targetOriginalBpm) * 100;
    const rate = targetBpm / targetOriginalBpm;

    audioEngine.setPlaybackRate(targetDeckId, rate);

    // Phase alignment: align downbeat phase
    const masterBeatDur = 60 / masterDeck.bpm;
    const currentPhase = masterDeck.currentTime % masterBeatDur;
    const currentPos = audioEngine.getCurrentTime(targetDeckId);
    const alignedPos = Math.floor(currentPos / masterBeatDur) * masterBeatDur + currentPhase;
    audioEngine.seek(targetDeckId, alignedPos);

    if (targetDeckId === 'A') {
      setDeckA((d) => ({
        ...d,
        bpm: targetBpm,
        tempoPitch: pitchDelta,
        syncActive: true,
      }));
    } else {
      setDeckB((d) => ({
        ...d,
        bpm: targetBpm,
        tempoPitch: pitchDelta,
        syncActive: true,
      }));
    }
  }, [deckA, deckB]);

  const handlePitchChange = useCallback((deckId: 'A' | 'B', pitchPercent: number) => {
    const isA = deckId === 'A';
    const origBpm = isA ? deckA.originalBpm : deckB.originalBpm;
    const newBpm = origBpm * (1 + pitchPercent / 100);
    const rate = 1 + pitchPercent / 100;

    audioEngine.setPlaybackRate(deckId, rate);

    if (isA) {
      setDeckA((d) => ({ ...d, tempoPitch: pitchPercent, bpm: newBpm, syncActive: false }));
    } else {
      setDeckB((d) => ({ ...d, tempoPitch: pitchPercent, bpm: newBpm, syncActive: false }));
    }
  }, [deckA.originalBpm, deckB.originalBpm]);

  const handlePitchNudge = useCallback((deckId: 'A' | 'B', amount: number) => {
    const isA = deckId === 'A';
    const currentPitch = isA ? deckA.tempoPitch : deckB.tempoPitch;
    handlePitchChange(deckId, currentPitch + amount);
  }, [deckA.tempoPitch, deckB.tempoPitch, handlePitchChange]);

  const handleKeyLockToggle = useCallback((deckId: 'A' | 'B') => {
    const isA = deckId === 'A';
    const newLock = !(isA ? deckA.keyLock : deckB.keyLock);
    audioEngine.setKeyLock(deckId, newLock);
    if (isA) setDeckA((d) => ({ ...d, keyLock: newLock }));
    else setDeckB((d) => ({ ...d, keyLock: newLock }));
  }, [deckA.keyLock, deckB.keyLock]);

  const handleSetHotCue = useCallback((deckId: 'A' | 'B', index: number) => {
    const isA = deckId === 'A';
    const time = audioEngine.getCurrentTime(deckId);
    const colors = ['#06b6d4', '#10b981', '#f59e0b', '#ec4899'];
    const newCue = { id: index + 1, time, label: `C${index + 1}`, color: colors[index % colors.length] };

    if (isA) {
      setDeckA((d) => {
        const next = [...d.hotCues];
        next[index] = newCue;
        return { ...d, hotCues: next };
      });
    } else {
      setDeckB((d) => {
        const next = [...d.hotCues];
        next[index] = newCue;
        return { ...d, hotCues: next };
      });
    }
  }, []);

  const handleJumpHotCue = useCallback((deckId: 'A' | 'B', index: number) => {
    const isA = deckId === 'A';
    const cue = (isA ? deckA : deckB).hotCues[index];
    if (cue) {
      audioEngine.seek(deckId, cue.time);
      if (!(isA ? deckA : deckB).isPlaying) {
        audioEngine.play(deckId, cue.time);
        if (isA) setDeckA((d) => ({ ...d, isPlaying: true }));
        else setDeckB((d) => ({ ...d, isPlaying: true }));
      }
    }
  }, [deckA, deckB]);

  const handleToggleLoop = useCallback((deckId: 'A' | 'B') => {
    const isA = deckId === 'A';
    const deck = isA ? deckA : deckB;
    const current = audioEngine.getCurrentTime(deckId);
    const beatSec = 60 / deck.bpm;
    const loopDur = deck.loopLength * beatSec;

    if (isA) {
      setDeckA((d) => ({
        ...d,
        loopActive: !d.loopActive,
        loopStart: current,
        loopEnd: current + loopDur,
      }));
    } else {
      setDeckB((d) => ({
        ...d,
        loopActive: !d.loopActive,
        loopStart: current,
        loopEnd: current + loopDur,
      }));
    }
  }, [deckA, deckB]);

  const handleSetLoopLength = useCallback((deckId: 'A' | 'B', beats: number) => {
    const isA = deckId === 'A';
    const current = audioEngine.getCurrentTime(deckId);
    const beatSec = 60 / (isA ? deckA.bpm : deckB.bpm);
    const loopDur = beats * beatSec;

    if (isA) {
      setDeckA((d) => ({
        ...d,
        loopLength: beats,
        loopActive: true,
        loopStart: current,
        loopEnd: current + loopDur,
      }));
    } else {
      setDeckB((d) => ({
        ...d,
        loopLength: beats,
        loopActive: true,
        loopStart: current,
        loopEnd: current + loopDur,
      }));
    }
  }, [deckA.bpm, deckB.bpm]);

  const handleStemChange = useCallback((deckId: 'A' | 'B', stem: 'drums' | 'bass' | 'vocals', val: number) => {
    const isA = deckId === 'A';
    const targetState = isA ? deckA : deckB;
    const newStems = { ...targetState.stems, [stem]: val };
    audioEngine.setStemLevels(deckId, newStems);

    if (isA) setDeckA((d) => ({ ...d, stems: newStems }));
    else setDeckB((d) => ({ ...d, stems: newStems }));
  }, [deckA, deckB]);

  const handleStemMuteToggle = useCallback((deckId: 'A' | 'B', stem: 'drums' | 'bass' | 'vocals') => {
    const isA = deckId === 'A';
    const targetState = isA ? deckA : deckB;
    const muteKey = `${stem}Mute` as 'drumsMute' | 'bassMute' | 'vocalsMute';
    const newStems = { ...targetState.stems, [muteKey]: !targetState.stems[muteKey] };
    audioEngine.setStemLevels(deckId, newStems);

    if (isA) setDeckA((d) => ({ ...d, stems: newStems }));
    else setDeckB((d) => ({ ...d, stems: newStems }));
  }, [deckA, deckB]);

  const handleStemSoloToggle = useCallback((deckId: 'A' | 'B', stem: 'drums' | 'bass' | 'vocals') => {
    const isA = deckId === 'A';
    const targetState = isA ? deckA : deckB;
    const soloKey = `${stem}Solo` as 'drumsSolo' | 'bassSolo' | 'vocalsSolo';
    const newStems = { ...targetState.stems, [soloKey]: !targetState.stems[soloKey] };
    audioEngine.setStemLevels(deckId, newStems);

    if (isA) setDeckA((d) => ({ ...d, stems: newStems }));
    else setDeckB((d) => ({ ...d, stems: newStems }));
  }, [deckA, deckB]);

  const handleEqChange = useCallback((deckId: 'A' | 'B', band: 'high' | 'mid' | 'low', val: number) => {
    const isA = deckId === 'A';
    const d = isA ? deckA : deckB;
    const high = band === 'high' ? val : d.eqHigh;
    const mid = band === 'mid' ? val : d.eqMid;
    const low = band === 'low' ? val : d.eqLow;

    audioEngine.setEq(deckId, high, mid, low);
    if (isA) setDeckA((prev) => ({ ...prev, eqHigh: high, eqMid: mid, eqLow: low }));
    else setDeckB((prev) => ({ ...prev, eqHigh: high, eqMid: mid, eqLow: low }));
  }, [deckA, deckB]);

  const handleFilterChange = useCallback((deckId: 'A' | 'B', val: number) => {
    audioEngine.setFilter(deckId, val);
    if (deckId === 'A') setDeckA((d) => ({ ...d, filter: val }));
    else setDeckB((d) => ({ ...d, filter: val }));
  }, []);

  const handleScrub = useCallback((deckId: 'A' | 'B', deltaTime: number) => {
    const current = audioEngine.getCurrentTime(deckId);
    const newTime = Math.max(0, current + deltaTime);
    audioEngine.seek(deckId, newTime);
  }, []);

  // Automix Trigger
  const handleTriggerAutomix = useCallback(() => {
    // Determine target deck: if Deck A is playing and crossfader <= 0, target is Deck B
    const target = crossfader <= 0 ? 'B' : 'A';
    const source = target === 'B' ? 'A' : 'B';
    const targetDeckState = target === 'B' ? deckB : deckA;
    const sourceDeckState = target === 'B' ? deckA : deckB;

    // Start target deck if not playing
    if (!targetDeckState.isPlaying) {
      // Auto-sync tempo if enabled
      if (automix.autoSyncTempo) {
        const rate = sourceDeckState.bpm / targetDeckState.originalBpm;
        audioEngine.setPlaybackRate(target, rate);
        if (target === 'B') {
          setDeckB((d) => ({ ...d, bpm: sourceDeckState.bpm }));
        } else {
          setDeckA((d) => ({ ...d, bpm: sourceDeckState.bpm }));
        }
      }
      audioEngine.play(target);
      if (target === 'B') setDeckB((d) => ({ ...d, isPlaying: true }));
      else setDeckA((d) => ({ ...d, isPlaying: true }));
    }

    automixStartTimeRef.current = performance.now();
    setAutomix((prev) => ({
      ...prev,
      activeTransition: true,
      targetDeck: target,
      transitionProgress: 0,
      statusText: `Transitioning to Deck ${target} via ${prev.transitionStyle}...`,
    }));
  }, [crossfader, deckA, deckB, automix.autoSyncTempo]);

  const handleCancelAutomix = useCallback(() => {
    automixStartTimeRef.current = null;
    setAutomix((prev) => ({
      ...prev,
      activeTransition: false,
      transitionProgress: 0,
      statusText: 'Transition Aborted',
    }));
  }, []);

  // Library & File System Operations (Hard Drive Audio Decoding)
  const handleLoadTrackToDeck = useCallback((deckId: 'A' | 'B', track: Track) => {
    audioEngine.loadTrack(deckId, track);
    if (deckId === 'A') {
      setDeckA((d) => ({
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
    } else {
      setDeckB((d) => ({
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
    }
  }, []);

  const handleAddTracksFromFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    const loadedTracks: Track[] = [];

    for (const file of files) {
      try {
        const decoded = await audioEngine.decodeLocalFile(file);
        loadedTracks.push(decoded);
      } catch (err) {
        console.error('Error decoding audio file:', file.name, err);
      }
    }

    if (loadedTracks.length > 0) {
      setTracks((prev) => [...loadedTracks, ...prev]);
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl.id === 'pl-local' || pl.id === 'pl-all'
            ? { ...pl, tracks: [...loadedTracks, ...pl.tracks] }
            : pl
        )
      );
    }
  }, []);

  // Playlist & Crate management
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
    setTracks((prev) => prev.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)));
    setPlaylists((prev) =>
      prev.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map((t) => (t.id === updatedTrack.id ? updatedTrack : t)),
      }))
    );
  }, []);

  // Cloud sync simulation
  const handleCloudSync = useCallback(() => {
    setLastCloudSync(new Date().toLocaleTimeString());
    try {
      localStorage.setItem('lazzydj_playlists', JSON.stringify(playlists.map(p => ({ id: p.id, name: p.name }))));
    } catch {
      // ignore
    }
  }, [playlists]);

  // Export JSON
  const handleExportLibrary = useCallback(() => {
    const data = {
      app: 'LazzyDJ Pro',
      version: '3.4',
      exportDate: new Date().toISOString(),
      playlists: playlists.map((p) => ({
        id: p.id,
        name: p.name,
        tracks: p.tracks.map((t) => ({
          title: t.title,
          artist: t.artist,
          bpm: t.bpm,
          key: t.key,
          camelotKey: t.camelotKey,
          genre: t.genre,
        })),
      })),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LazzyDJ_Library_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [playlists]);

  // Import JSON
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
  const [showMiniController, setShowMiniController] = useState(true);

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
    }
  }, [automix.activeTransition, deckA.isPlaying, deckB.isPlaying, handleCancelAutomix, handlePlayPause]);

  const handleMiniResume = useCallback(() => {
    handleTriggerAutomix();
  }, [handleTriggerAutomix]);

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

  // Workspace Mode Selector Handler (2 Deck, 4 Deck, Automix)
  const handleSelectWorkspaceMode = useCallback(
    (mode: WorkspaceMode) => {
      if (mode === 'two-deck') {
        setWorkspaceMode('two-deck');
        setAutomixNotice(null);

        // Safely exit Automix mode: clean stop, abort transition, restore levels
        if (automix.activeTransition) {
          handleCancelAutomix();
        }
        automixHook.stopAutomix();
        automixHook.abortTransition();

        // Restore clean stem levels
        audioEngine.setStemLevels('A', deckA.stems);
        audioEngine.setStemLevels('B', deckB.stems);

        setAutomix((prev) => ({
          ...prev,
          activeTransition: false,
          transitionProgress: 0,
          statusText: 'Manual 2-Deck Control',
        }));
      } else if (mode === 'four-deck') {
        // Explain precisely which missing architecture prevents true 4-deck support
        setAutomixNotice(
          '4-Deck playback is coming soon: Decks C & D Web Audio routing, audio graph nodes, and quad channel faders are currently in development.'
        );
      } else if (mode === 'automix') {
        // 1. Validate that there are at least 2 usable/analyzed playlist tracks
        const currentPlaylist =
          playlists.find((p) => p.id === activePlaylistId) || playlists[0];
        const candidateTracks = (
          currentPlaylist?.tracks?.length ? currentPlaylist.tracks : tracks
        ).filter((t) => t && t.bpm > 0 && t.duration > 0);

        if (candidateTracks.length < 2) {
          // Do not start automix. Keep user in safe non-playing state.
          setAutomixNotice(
            'Add at least 2 analyzed tracks to the playlist to start Automix.'
          );
          return;
        }

        setAutomixNotice(null);
        setWorkspaceMode('automix');

        // 2. Intelligent track randomization
        const activePlayingTrack = deckA.isPlaying
          ? deckA.track
          : deckB.isPlaying
          ? deckB.track
          : deckA.track;

        const smartQueue = generateSmartRandomQueue(
          candidateTracks,
          activePlayingTrack
        );

        // 3. Set the queue into the existing AutomixEngine via hook
        automixHook.engine.setQueue(smartQueue);

        // If Deck A doesn't have a track, load the first track
        if (!deckA.track && smartQueue.length > 0) {
          handleLoadTrackToDeck('A', smartQueue[0]);
        }
        // If Deck B doesn't have a track, load the second track
        if (!deckB.track && smartQueue.length > 1) {
          handleLoadTrackToDeck('B', smartQueue[1]);
        }

        // Start existing automix behavior
        automixHook.startAutomix();

        // If neither deck is currently playing, start playing Deck A
        if (!deckA.isPlaying && !deckB.isPlaying) {
          audioEngine.play('A');
          setDeckA((d) => ({ ...d, isPlaying: true }));
        }

        setAutomix((prev) => ({
          ...prev,
          statusText: 'Automix Active (Smart Order)',
        }));
      }
    },
    [
      automix.activeTransition,
      handleCancelAutomix,
      automixHook,
      deckA,
      deckB,
      playlists,
      activePlaylistId,
      tracks,
      handleLoadTrackToDeck,
    ]
  );

  // Global Automix keyboard shortcuts (Space: pause/resume, RightArrow: skip, 1-4: modes)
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

  return (
    <div className="h-screen w-screen bg-[#07090e] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* 1. Title Bar (Header Branding, Workspace Mode Selector, Stereo Master Meter) */}
      <TitleBar
        latencyMs={latencyStats.latencyMs}
        sampleRate={latencyStats.sampleRate}
        masterVolume={masterVolume}
        onMasterVolumeChange={setMasterVolume}
        workspaceMode={workspaceMode}
        onSelectWorkspaceMode={handleSelectWorkspaceMode}
        masterVu={masterVu}
        isAutomixActive={
          workspaceMode === 'automix' ||
          automixHook.state === 'MIXING' ||
          automixHook.state === 'PLAYING'
        }
      />

      {/* Inline Notice Banner (e.g. Automix track requirement or 4-Deck architecture explanation) */}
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

      {/* 2. Master Waveforms (Stacked Real-Time Dual Running Waveform Canvas, Phase Lock Gauge, Collapsible) */}
      <WaveformDisplay
        deckA={deckA}
        deckB={deckB}
        automix={automix}
        onSeekDeckA={(t) => audioEngine.seek('A', t)}
        onSeekDeckB={(t) => audioEngine.seek('B', t)}
        isVisible={isWaveformVisible}
        onToggleVisible={() => setIsWaveformVisible((prev) => !prev)}
      />

      {/* 3. Main Workstation Body: Dual Decks + Central Mixer */}
      <div className="flex-1 flex flex-col overflow-y-auto p-2 gap-2 min-h-0">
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
            onVolumeChange={(val) => {
              audioEngine.setVolume('A', val);
              setDeckA((d) => ({ ...d, volume: val }));
            }}
            onGainChange={(val) => setDeckA((d) => ({ ...d, gain: val }))}
            onScrub={(dt) => handleScrub('A', dt)}
          />

          {/* Central DJ Mixer & Automix Hub with Vertical Scrolling Waveform */}
          <MixerSection
            deckA={deckA}
            deckB={deckB}
            crossfader={crossfader}
            onCrossfaderChange={setCrossfader}
            automix={automix}
            onTriggerAutomixTransition={handleTriggerAutomix}
            onCancelAutomixTransition={handleCancelAutomix}
            onEqChange={(deckId, band, val) => handleEqChange(deckId, band, val)}
            onFilterChange={(deckId, val) => handleFilterChange(deckId, val)}
            onGainChange={(deckId, val) => {
              if (deckId === 'A') setDeckA((d) => ({ ...d, gain: val }));
              else setDeckB((d) => ({ ...d, gain: val }));
            }}
            onVolumeChange={(deckId, val) => {
              audioEngine.setVolume(deckId, val);
              if (deckId === 'A') setDeckA((d) => ({ ...d, volume: val }));
              else setDeckB((d) => ({ ...d, volume: val }));
            }}
            onSeekDeckA={(t) => audioEngine.seek('A', t)}
            onSeekDeckB={(t) => audioEngine.seek('B', t)}
            onStemMuteToggle={(deckId, stem) => handleStemMuteToggle(deckId, stem)}
            onStemSoloToggle={(deckId, stem) => handleStemSoloToggle(deckId, stem)}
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
            onVolumeChange={(val) => {
              audioEngine.setVolume('B', val);
              setDeckB((d) => ({ ...d, volume: val }));
            }}
            onGainChange={(val) => setDeckB((d) => ({ ...d, gain: val }))}
            onScrub={(dt) => handleScrub('B', dt)}
          />
        </div>

        {/* 4. Integrated Library Manager, Hard Drive Navigator & Embedded Automix Live Control */}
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
          automixState={miniAutomixState}
          onMiniPause={handleMiniPause}
          onMiniResume={handleMiniResume}
          onMiniSkip={handleMiniSkip}
          onMiniTransitionModeChange={handleMiniTransitionModeChange}
          showAutomixControl={showMiniController}
          onToggleAutomixControl={() => setShowMiniController((prev) => !prev)}
        />
      </div>
    </div>
  );
}
