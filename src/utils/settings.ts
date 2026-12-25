// Choices made in the Settings window. Saved on this computer.
import { useSyncExternalStore } from 'react';
import type { AutomixConfig } from '../audio/automixEngine';

export interface Settings {
  outputId: string; // sound card or headphones; '' follows Windows
  crossfaderCurve: 'linear' | 'logarithmic' | 'exponential';
  tempoRange: 8 | 16 | 50;
  keyLock: boolean;
  fadeBeats: number;
  showWaveforms: boolean;
  askBeforeClose: boolean;
  autoEffects: boolean; // random effect during Auto Mix transitions
  effectsOff: string[]; // effects switched off in Settings
  stemsOnLoad: boolean; // split a song as soon as it goes on a deck
  autoGain: boolean; // play every song about as loud
  queueEnd: 'repeat' | 'library' | 'stop'; // what Auto Mix does after the last song in its list
  previewOutputId: string; // sound output for song previews; '' plays them with the mix
  automix: Partial<Pick<AutomixConfig, 'transitionMode' | 'phraseLengthBars' | 'syncTempo' | 'harmonicMixing' | 'autoEqBassSwap' | 'stemMix' | 'crossfadeCurve' | 'preservePitch' | 'autoKeyMatch'>>;
}

export const DEFAULT_SETTINGS: Settings = {
  outputId: '',
  crossfaderCurve: 'logarithmic',
  tempoRange: 8,
  keyLock: true,
  fadeBeats: 8,
  showWaveforms: true,
  askBeforeClose: true,
  autoEffects: false,
  effectsOff: [],
  stemsOnLoad: false,
  autoGain: true,
  queueEnd: 'repeat',
  previewOutputId: '',
  automix: {},
};

const KEY = 'lazzydj.settings';
const listeners = new Set<() => void>();

function read(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current = read();

export const getSettings = () => current;

export function updateSettings(change: Partial<Settings>) {
  current = { ...current, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // The choice still applies until the app is closed
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useSettings = () => useSyncExternalStore(subscribe, getSettings);
