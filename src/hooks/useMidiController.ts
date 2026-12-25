import { useState, useEffect, useCallback, useRef } from 'react';
import { midiManager } from '../audio/midiManager';
import type { StemAction } from '../utils/stems';
import { MidiAction, MidiMapping, MidiDeviceInfo } from '../types';

export interface UseMidiControllerOptions {
  onDeckPlayPause?: (deckId: 'A' | 'B' | 'C' | 'D') => void;
  onDeckCue?: (deckId: 'A' | 'B' | 'C' | 'D') => void;
  onDeckSync?: (deckId: 'A' | 'B' | 'C' | 'D') => void;
  onDeckPitch?: (deckId: 'A' | 'B' | 'C' | 'D', pitchPercent: number) => void;
  onDeckJog?: (deckId: 'A' | 'B' | 'C' | 'D', deltaSeconds: number) => void;
  onMixerVolume?: (deckId: 'A' | 'B' | 'C' | 'D', volume: number) => void;
  onCrossfader?: (position: number) => void;
  onAutomixStart?: () => void;
  onAutomixPauseResume?: () => void;
  onAutomixStop?: () => void;
  onAutomixSkip?: () => void;
  onDeckHotCue?: (deckId: 'A' | 'B' | 'C' | 'D', index: number) => void;
  onDeckLoop?: (deckId: 'A' | 'B' | 'C' | 'D', change: 'toggle' | 'half' | 'double') => void;
  onEffect?: (name: string) => void;
  onDeckStem?: (deckId: 'A' | 'B' | 'C' | 'D', action: StemAction) => void;
}

export function useMidiController(options: UseMidiControllerOptions = {}) {
  const [isSupported] = useState(() => midiManager.getSupported());
  const [isEnabled, setIsEnabled] = useState(() => midiManager.getEnabled());
  const [devices, setDevices] = useState<MidiDeviceInfo[]>(() => midiManager.getConnectedDevices());
  const [mappings, setMappings] = useState<MidiMapping[]>(() => midiManager.getMappings());
  const [activeLearnAction, setActiveLearnAction] = useState<MidiAction | null>(null);
  const [lastActivity, setLastActivity] = useState<string | null>(null);
  const [midiLogs, setMidiLogs] = useState<Array<{ timestamp: number; device: string; data: string; description: string }>>([]);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const connectMidi = useCallback(async () => {
    const success = await midiManager.init();
    setIsEnabled(success);
    if (success) localStorage.setItem('lazzydj.midi', '1');
    setDevices(midiManager.getConnectedDevices());
    return success;
  }, []);

  useEffect(() => {
    // Listen for device hot-plugging
    const unsubDevices = midiManager.onDeviceListChange((devs) => {
      setDevices(devs);
      setIsEnabled(midiManager.getEnabled());
    });

    // Listen for debug logs
    const unsubLogs = midiManager.onLog((log) => {
      setLastActivity(log.description);
      setMidiLogs((prev) => [log, ...prev.slice(0, 49)]);
    });

    // Listen for mapped actions
    const unsubActions = midiManager.onAction((action, value) => {
      const opts = optionsRef.current;
      const pad = /^deck([ABCD])\.(hotcue([1-4])|loop|loopHalf|loopDouble)$/.exec(action);
      if (pad) {
        const deckId = pad[1] as 'A' | 'B' | 'C' | 'D';
        if (pad[3]) opts.onDeckHotCue?.(deckId, Number(pad[3]) - 1);
        else opts.onDeckLoop?.(deckId, pad[2] === 'loop' ? 'toggle' : pad[2] === 'loopHalf' ? 'half' : 'double');
        return;
      }
      const stem = /^deck([ABCD])\.(stemVocals|stemDrums|stemBass|stemMelody|acapella|instrumental|vocalEcho|stemsAll)$/.exec(action);
      if (stem) {
        const names: Record<string, StemAction> = { stemVocals: 'vocals', stemDrums: 'drums', stemBass: 'bass', stemMelody: 'other', acapella: 'acapella', instrumental: 'instrumental', vocalEcho: 'vocalEcho', stemsAll: 'all' };
        opts.onDeckStem?.(stem[1] as 'A' | 'B' | 'C' | 'D', names[stem[2]]);
        return;
      }
      if (action.startsWith('fx.')) {
        opts.onEffect?.(action.slice(3));
        return;
      }
      switch (action) {
        case 'deckA.playPause':
          opts.onDeckPlayPause?.('A');
          break;
        case 'deckA.cue':
          opts.onDeckCue?.('A');
          break;
        case 'deckA.sync':
          opts.onDeckSync?.('A');
          break;
        case 'deckA.pitch':
          opts.onDeckPitch?.('A', value);
          break;
        case 'deckA.jog':
          opts.onDeckJog?.('A', value);
          break;

        case 'deckB.playPause':
          opts.onDeckPlayPause?.('B');
          break;
        case 'deckB.cue':
          opts.onDeckCue?.('B');
          break;
        case 'deckB.sync':
          opts.onDeckSync?.('B');
          break;
        case 'deckB.pitch':
          opts.onDeckPitch?.('B', value);
          break;
        case 'deckB.jog':
          opts.onDeckJog?.('B', value);
          break;

        case 'deckC.playPause':
          opts.onDeckPlayPause?.('C');
          break;
        case 'deckC.cue':
          opts.onDeckCue?.('C');
          break;
        case 'deckC.sync':
          opts.onDeckSync?.('C');
          break;
        case 'deckC.pitch':
          opts.onDeckPitch?.('C', value);
          break;
        case 'deckC.jog':
          opts.onDeckJog?.('C', value);
          break;

        case 'deckD.playPause':
          opts.onDeckPlayPause?.('D');
          break;
        case 'deckD.cue':
          opts.onDeckCue?.('D');
          break;
        case 'deckD.sync':
          opts.onDeckSync?.('D');
          break;
        case 'deckD.pitch':
          opts.onDeckPitch?.('D', value);
          break;
        case 'deckD.jog':
          opts.onDeckJog?.('D', value);
          break;

        case 'mixer.channelA.volume':
          opts.onMixerVolume?.('A', value);
          break;
        case 'mixer.channelB.volume':
          opts.onMixerVolume?.('B', value);
          break;
        case 'mixer.channelC.volume':
          opts.onMixerVolume?.('C', value);
          break;
        case 'mixer.channelD.volume':
          opts.onMixerVolume?.('D', value);
          break;
        case 'mixer.crossfader':
          opts.onCrossfader?.(value);
          break;

        case 'automix.start':
          opts.onAutomixStart?.();
          break;
        case 'automix.pauseResume':
          opts.onAutomixPauseResume?.();
          break;
        case 'automix.stop':
          opts.onAutomixStop?.();
          break;
        case 'automix.skip':
          opts.onAutomixSkip?.();
          break;
      }
    });

    return () => {
      unsubDevices();
      unsubLogs();
      unsubActions();
    };
  }, []);

  // Once a controller has been connected, connect again when the app starts
  useEffect(() => {
    if (localStorage.getItem('lazzydj.midi') === '1') connectMidi();
  }, [connectMidi]);

  const startLearn = useCallback((action: MidiAction) => {
    setActiveLearnAction(action);
    midiManager.startMidiLearn(action, (newMapping) => {
      setActiveLearnAction(null);
      setMappings(midiManager.getMappings());
    });
  }, []);

  const cancelLearn = useCallback(() => {
    midiManager.cancelMidiLearn();
    setActiveLearnAction(null);
  }, []);

  const resetMappings = useCallback(() => {
    midiManager.resetDefaultMappings();
    setMappings(midiManager.getMappings());
  }, []);

  return {
    isSupported,
    isEnabled,
    devices,
    mappings,
    activeLearnAction,
    lastActivity,
    midiLogs,
    connectMidi,
    startLearn,
    cancelLearn,
    resetMappings,
  };
}
