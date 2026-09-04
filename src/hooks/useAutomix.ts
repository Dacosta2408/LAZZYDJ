/**
 * LAZZYDJ - React Hook for AutomixEngine
 * 
 * Provides reactive React state bindings, event subscriptions, and controls
 * for the Web Audio API AutomixEngine.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  AutomixEngine,
  AutomixState,
  AutomixConfig,
  TransitionEvent,
  AutomixError,
  DEFAULT_AUTOMIX_CONFIG,
} from '../audio/automixEngine';
import { Track } from '../types';

export interface UseAutomixReturn {
  // Reactive State
  state: AutomixState;
  config: AutomixConfig;
  queue: Track[];
  activeTransition: TransitionEvent | null;
  transitionProgress: number; // 0 to 1
  lastError: AutomixError | null;

  // Actions
  startAutomix: () => void;
  stopAutomix: () => void;
  triggerTransition: () => void;
  abortTransition: () => void;
  updateConfig: (partial: Partial<AutomixConfig>) => void;
  enqueue: (tracks: Track | Track[]) => void;
  enqueueNext: (track: Track) => void;
  removeFromQueue: (trackId: string) => void;
  clearQueue: () => void;
  shuffleQueue: () => void;
  clearError: () => void;

  // Underlying engine reference
  engine: AutomixEngine;
}

// Singleton engine instance for application-wide audio continuity
let globalAutomixEngine: AutomixEngine | null = null;

export function getGlobalAutomixEngine(): AutomixEngine {
  if (!globalAutomixEngine) {
    globalAutomixEngine = new AutomixEngine();
  }
  return globalAutomixEngine;
}

/**
 * useAutomix React Hook
 * 
 * @param initialTracks Optional initial playlist tracks to populate queue
 * @param initialConfig Optional initial config overrides
 */
export function useAutomix(
  initialTracks?: Track[],
  initialConfig?: Partial<AutomixConfig>
): UseAutomixReturn {
  const engineRef = useRef<AutomixEngine>(getGlobalAutomixEngine());
  const engine = engineRef.current;

  const [state, setState] = useState<AutomixState>(engine.getState());
  const [config, setConfig] = useState<AutomixConfig>(() => ({
    ...DEFAULT_AUTOMIX_CONFIG,
    ...initialConfig,
  }));
  const [queue, setQueue] = useState<Track[]>(() => engine.getQueue());
  const [activeTransition, setActiveTransition] = useState<TransitionEvent | null>(null);
  const [transitionProgress, setTransitionProgress] = useState<number>(0);
  const [lastError, setLastError] = useState<AutomixError | null>(null);

  // Initialize queue if provided
  useEffect(() => {
    if (initialTracks && initialTracks.length > 0 && engine.getQueue().length === 0) {
      engine.setQueue(initialTracks);
    }
    if (initialConfig) {
      engine.updateConfig(initialConfig);
      setConfig(engine.getConfig());
    }
  }, [initialTracks, initialConfig, engine]);

  // Subscribe to Engine Events
  useEffect(() => {
    const unsubState = engine.on('stateChange', (newState) => {
      setState(newState);
      if (newState !== 'MIXING') {
        setTransitionProgress(0);
      }
    });

    const unsubQueue = engine.on('queueUpdate', (newQueue) => {
      setQueue(newQueue);
    });

    const unsubStart = engine.on('transitionStart', (event) => {
      setActiveTransition(event);
      setTransitionProgress(0);
    });

    const unsubProgress = engine.on('transitionProgress', (progress, event) => {
      setTransitionProgress(progress);
      setActiveTransition(event);
    });

    const unsubEnd = engine.on('transitionEnd', () => {
      setActiveTransition(null);
      setTransitionProgress(0);
    });

    const unsubError = engine.on('error', (err) => {
      setLastError(err);
    });

    return () => {
      unsubState();
      unsubQueue();
      unsubStart();
      unsubProgress();
      unsubEnd();
      unsubError();
    };
  }, [engine]);

  // Control Actions
  const startAutomix = useCallback(() => {
    setLastError(null);
    engine.start();
  }, [engine]);

  const stopAutomix = useCallback(() => {
    engine.stop();
  }, [engine]);

  const triggerTransition = useCallback(() => {
    setLastError(null);
    engine.triggerTransition();
  }, [engine]);

  const abortTransition = useCallback(() => {
    engine.abortTransition();
    setActiveTransition(null);
    setTransitionProgress(0);
  }, [engine]);

  const updateConfig = useCallback(
    (partial: Partial<AutomixConfig>) => {
      engine.updateConfig(partial);
      setConfig(engine.getConfig());
    },
    [engine]
  );

  const enqueue = useCallback(
    (tracks: Track | Track[]) => {
      engine.enqueue(tracks);
    },
    [engine]
  );

  const enqueueNext = useCallback(
    (track: Track) => {
      engine.enqueueNext(track);
    },
    [engine]
  );

  const removeFromQueue = useCallback(
    (trackId: string) => {
      engine.removeFromQueue(trackId);
    },
    [engine]
  );

  const clearQueue = useCallback(() => {
    engine.clearQueue();
  }, [engine]);

  const shuffleQueue = useCallback(() => {
    engine.shuffleQueue();
  }, [engine]);

  const clearError = useCallback(() => {
    setLastError(null);
  }, []);

  return {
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
  };
}
