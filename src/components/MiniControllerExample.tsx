/**
 * Example Integration: MiniController with useAutomix Hook
 * 
 * Demonstrates how to wire the MiniController component to the LAZZYDJ useAutomix hook,
 * translating engine state machine transitions, queue state, and crossfade progress
 * into the MiniController props.
 */

import React, { useMemo, useState } from 'react';
import { MiniController, MiniTransitionMode, MiniAutomixState } from './MiniController';
import { useAutomix } from '../hooks/useAutomix';
import { Track } from '../types';

export interface MiniControllerWithAutomixProps {
  availableTracks?: Track[];
  initialCorner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  className?: string;
}

export const MiniControllerWithAutomix: React.FC<MiniControllerWithAutomixProps> = ({
  availableTracks = [],
  initialCorner = 'bottom-right',
  className = '',
}) => {
  const {
    state,
    config,
    queue,
    activeTransition,
    transitionProgress,
    startAutomix,
    stopAutomix,
    triggerTransition,
    updateConfig,
  } = useAutomix(availableTracks);

  const [isPausedByUser, setIsPausedByUser] = useState(false);

  // Map AutomixEngine's TransitionMode ('SMOOTH' | 'CUT' | 'MASHUP') to MiniTransitionMode
  const miniTransitionMode: MiniTransitionMode = useMemo(() => {
    switch (config.transitionMode) {
      case 'CUT':
        return 'Cut';
      case 'MASHUP':
        return 'Mashup';
      case 'SMOOTH':
      default:
        return 'Smooth';
    }
  }, [config.transitionMode]);

  // Determine current active track and next queued track
  const currentTrack = activeTransition?.outgoingTrack || queue[0] || null;
  const nextTrack = activeTransition?.incomingTrack || queue[1] || (queue[0] !== currentTrack ? queue[0] : null);

  // Compose the reactive MiniAutomixState object
  const automixState: MiniAutomixState = useMemo(() => {
    const isLive = state === 'PLAYING' || state === 'MIXING' || state === 'CUEING';
    const outgoingBpm = currentTrack?.bpm || 124;
    const incomingBpm = nextTrack?.bpm || outgoingBpm;

    return {
      isActive: isLive && !isPausedByUser,
      isPaused: isPausedByUser || state === 'IDLE',
      currentTrack,
      nextTrack,
      bpm: {
        outgoing: outgoingBpm,
        incoming: incomingBpm,
      },
      transitionMode: miniTransitionMode,
      transitionProgress,
    };
  }, [state, isPausedByUser, currentTrack, nextTrack, miniTransitionMode, transitionProgress]);

  // Handlers
  const handlePause = () => {
    setIsPausedByUser(true);
    // Automix pauses at next transition drop / stops scheduling new transitions
    stopAutomix();
  };

  const handleResume = () => {
    setIsPausedByUser(false);
    startAutomix();
  };

  const handleSkip = () => {
    // Jump to next track immediately by triggering phrase transition
    triggerTransition();
  };

  const handleTransitionModeChange = (mode: MiniTransitionMode) => {
    // Update underlying AutomixEngine config
    let engineMode: 'SMOOTH' | 'CUT' | 'MASHUP' = 'SMOOTH';
    if (mode === 'Cut') engineMode = 'CUT';
    else if (mode === 'Mashup') engineMode = 'MASHUP';
    else if (mode === 'Echo') engineMode = 'SMOOTH'; // Echo mapped to smooth tail blend

    updateConfig({
      transitionMode: engineMode,
    });
  };

  return (
    <MiniController
      automixState={automixState}
      onPause={handlePause}
      onResume={handleResume}
      onSkip={handleSkip}
      onTransitionModeChange={handleTransitionModeChange}
      initialCorner={initialCorner}
      enableKeyboardShortcuts={true}
      className={className}
    />
  );
};
