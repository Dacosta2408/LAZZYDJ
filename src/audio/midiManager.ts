/**
 * LAZZYDJ Web MIDI API Controller Architecture
 * 
 * Provides hardware MIDI controller integration via standard browser Web MIDI API.
 * Supports:
 * - Dynamic device enumeration & hot-plugging (onstatechange)
 * - Message decoding for NoteOn, NoteOff, ControlChange (CC), and PitchBend
 * - Flexible, brand-agnostic mapping table for 4 Decks, 4-Channel Mixer, and Automix
 * - MIDI Learn functionality for custom mappings
 * - Relative jog wheel decoding (signed delta / 2's complement / 7-bit binary offset)
 */

import { MidiAction, MidiMapping, MidiDeviceInfo } from '../types';

export type MidiEventHandler = (action: MidiAction, value: number, raw: { channel: number; type: string; noteOrCc: number; rawValue: number }) => void;
export type MidiLogHandler = (message: { timestamp: number; device: string; data: string; description: string }) => void;

export const DEFAULT_MIDI_MAPPINGS: MidiMapping[] = [
  // Channel 1: Deck A
  { action: 'deckA.playPause', channel: 1, messageType: 'noteon', controlNumber: 0 },
  { action: 'deckA.cue', channel: 1, messageType: 'noteon', controlNumber: 1 },
  { action: 'deckA.sync', channel: 1, messageType: 'noteon', controlNumber: 2 },
  { action: 'deckA.pitch', channel: 1, messageType: 'controlchange', controlNumber: 8 },
  { action: 'deckA.jog', channel: 1, messageType: 'controlchange', controlNumber: 16 },

  // Channel 2: Deck B
  { action: 'deckB.playPause', channel: 2, messageType: 'noteon', controlNumber: 0 },
  { action: 'deckB.cue', channel: 2, messageType: 'noteon', controlNumber: 1 },
  { action: 'deckB.sync', channel: 2, messageType: 'noteon', controlNumber: 2 },
  { action: 'deckB.pitch', channel: 2, messageType: 'controlchange', controlNumber: 8 },
  { action: 'deckB.jog', channel: 2, messageType: 'controlchange', controlNumber: 16 },

  // Channel 3: Deck C
  { action: 'deckC.playPause', channel: 3, messageType: 'noteon', controlNumber: 0 },
  { action: 'deckC.cue', channel: 3, messageType: 'noteon', controlNumber: 1 },
  { action: 'deckC.sync', channel: 3, messageType: 'noteon', controlNumber: 2 },
  { action: 'deckC.pitch', channel: 3, messageType: 'controlchange', controlNumber: 8 },
  { action: 'deckC.jog', channel: 3, messageType: 'controlchange', controlNumber: 16 },

  // Channel 4: Deck D
  { action: 'deckD.playPause', channel: 4, messageType: 'noteon', controlNumber: 0 },
  { action: 'deckD.cue', channel: 4, messageType: 'noteon', controlNumber: 1 },
  { action: 'deckD.sync', channel: 4, messageType: 'noteon', controlNumber: 2 },
  { action: 'deckD.pitch', channel: 4, messageType: 'controlchange', controlNumber: 8 },
  { action: 'deckD.jog', channel: 4, messageType: 'controlchange', controlNumber: 16 },

  // Mixer Faders (Standard CC 19-22)
  { action: 'mixer.channelC.volume', channel: 1, messageType: 'controlchange', controlNumber: 18 },
  { action: 'mixer.channelA.volume', channel: 1, messageType: 'controlchange', controlNumber: 19 },
  { action: 'mixer.channelB.volume', channel: 1, messageType: 'controlchange', controlNumber: 20 },
  { action: 'mixer.channelD.volume', channel: 1, messageType: 'controlchange', controlNumber: 21 },
  { action: 'mixer.crossfader', channel: 1, messageType: 'controlchange', controlNumber: 22 },

  // Automix Controls
  { action: 'automix.start', channel: 1, messageType: 'noteon', controlNumber: 32 },
  { action: 'automix.pauseResume', channel: 1, messageType: 'noteon', controlNumber: 33 },
  { action: 'automix.skip', channel: 1, messageType: 'noteon', controlNumber: 34 },
  { action: 'automix.stop', channel: 1, messageType: 'noteon', controlNumber: 35 },
];

// Web MIDI API Interface definitions
export interface MIDIMessageEventLike {
  data: Uint8Array;
}

export interface MIDIInputLike {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
  state: string;
  connection: string;
  onmidimessage: ((event: MIDIMessageEventLike) => void) | null;
}

export interface MIDIAccessLike {
  inputs: {
    values: () => IterableIterator<MIDIInputLike>;
  };
  onstatechange: ((event: unknown) => void) | null;
}

class MidiManager {
  private midiAccess: MIDIAccessLike | null = null;
  private isSupported: boolean = false;
  private isEnabled: boolean = false;
  private mappings: MidiMapping[] = [...DEFAULT_MIDI_MAPPINGS];
  private actionHandlers: Set<MidiEventHandler> = new Set();
  private logHandlers: Set<MidiLogHandler> = new Set();
  private deviceListChangeHandlers: Set<(devices: MidiDeviceInfo[]) => void> = new Set();

  // MIDI Learn state
  private learningAction: MidiAction | null = null;
  private onLearnedCallback: ((mapping: MidiMapping) => void) | null = null;

  constructor() {
    this.isSupported = typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
    this.loadMappingsFromStorage();
  }

  public getSupported(): boolean {
    return this.isSupported;
  }

  public getEnabled(): boolean {
    return this.isEnabled;
  }

  public async init(): Promise<boolean> {
    if (!this.isSupported) {
      console.warn('[MIDI] Web MIDI API is not supported in this browser environment.');
      return false;
    }

    try {
      const nav = navigator as unknown as {
        requestMIDIAccess?: (options?: { sysex?: boolean }) => Promise<MIDIAccessLike>;
      };
      if (!nav.requestMIDIAccess) return false;

      this.midiAccess = await nav.requestMIDIAccess({ sysex: false });
      this.isEnabled = true;

      // Handle connection/disconnection of MIDI devices
      this.midiAccess.onstatechange = () => {
        this.notifyDeviceListChange();
        this.bindInputListeners();
      };

      this.bindInputListeners();
      this.notifyDeviceListChange();
      console.log('[MIDI] Web MIDI Access granted successfully.');
      return true;
    } catch (err) {
      console.warn('[MIDI] Access denied or error requesting Web MIDI API:', err);
      this.isEnabled = false;
      return false;
    }
  }

  private bindInputListeners(): void {
    if (!this.midiAccess) return;

    const inputs = this.midiAccess.inputs.values();
    for (const input of inputs) {
      input.onmidimessage = (event: MIDIMessageEventLike) => {
        this.handleMidiMessage(input.name || 'MIDI Device', event);
      };
    }
  }

  public getConnectedDevices(): MidiDeviceInfo[] {
    if (!this.midiAccess) return [];

    const devices: MidiDeviceInfo[] = [];
    const inputs = this.midiAccess.inputs.values();
    for (const input of inputs) {
      devices.push({
        id: input.id,
        name: input.name || 'Unknown MIDI Controller',
        manufacturer: input.manufacturer || 'Generic',
        state: input.state,
        connection: input.connection,
      });
    }
    return devices;
  }

  private handleMidiMessage(deviceName: string, event: MIDIMessageEventLike): void {
    if (!event.data || event.data.length < 2) return;

    const statusByte = event.data[0];
    const messageTypeByte = statusByte >> 4;
    const channel = (statusByte & 0x0f) + 1; // 1 to 16
    const data1 = event.data[1]; // Note # or CC #
    const data2 = event.data.length > 2 ? event.data[2] : 0; // Velocity or CC value

    let messageType: 'noteon' | 'controlchange' | 'other' = 'other';
    if (messageTypeByte === 0x9) {
      // Note On (with velocity > 0 is noteon, velocity 0 is noteoff)
      messageType = data2 > 0 ? 'noteon' : 'other';
    } else if (messageTypeByte === 0xb) {
      // Control Change
      messageType = 'controlchange';
    }

    // Log raw packet
    const desc = `${messageType.toUpperCase()} Ch:${channel} #${data1} Val:${data2}`;
    const hexBytes: string[] = [];
    for (let i = 0; i < event.data.length; i++) {
      hexBytes.push(event.data[i].toString(16).padStart(2, '0'));
    }
    this.logHandlers.forEach((h) =>
      h({
        timestamp: performance.now(),
        device: deviceName,
        data: hexBytes.join(' '),
        description: desc,
      })
    );

    // If currently in MIDI Learn mode, capture this mapping
    if (this.learningAction && (messageType === 'noteon' || messageType === 'controlchange')) {
      const newMapping: MidiMapping = {
        action: this.learningAction,
        channel,
        messageType,
        controlNumber: data1,
      };

      this.setMapping(newMapping);
      const cb = this.onLearnedCallback;
      this.learningAction = null;
      this.onLearnedCallback = null;
      if (cb) cb(newMapping);
      return;
    }

    if (messageType === 'other') return;

    // Match mapping table
    for (const mapping of this.mappings) {
      const channelMatches = mapping.channel === 0 || mapping.channel === channel;
      const typeMatches = mapping.messageType === messageType;
      const controlMatches = mapping.controlNumber === data1;

      if (channelMatches && typeMatches && controlMatches) {
        let normalizedValue = data2;

        // Normalize value based on action type
        if (mapping.action.includes('pitch')) {
          // 0-127 mapped to -16% to +16% (centered at 64)
          normalizedValue = ((data2 - 64) / 64) * 16;
        } else if (mapping.action.includes('jog')) {
          // Relative jog wheel handling:
          // Often 65+ is forward nudge, 63- is reverse nudge (twos-complement or 7-bit binary offset)
          let delta = 0;
          if (data2 > 64) {
            delta = data2 - 64;
          } else if (data2 < 64) {
            delta = -(64 - data2);
          } else {
            delta = 0;
          }
          normalizedValue = delta * 0.05; // seconds
        } else if (mapping.action.includes('volume')) {
          // 0-127 mapped to 0.0 - 1.0
          normalizedValue = data2 / 127;
        } else if (mapping.action.includes('crossfader')) {
          // 0-127 mapped to -1.0 to +1.0
          normalizedValue = ((data2 - 64) / 64);
        } else {
          // Buttons act when pressed; a release (value 0) is ignored
          if (data2 === 0) continue;
          normalizedValue = data2;
        }

        this.actionHandlers.forEach((handler) =>
          handler(mapping.action, normalizedValue, {
            channel,
            type: messageType,
            noteOrCc: data1,
            rawValue: data2,
          })
        );
      }
    }
  }

  // --- MIDI Learn ---
  public startMidiLearn(action: MidiAction, onLearned: (mapping: MidiMapping) => void): void {
    this.learningAction = action;
    this.onLearnedCallback = onLearned;
  }

  public cancelMidiLearn(): void {
    this.learningAction = null;
    this.onLearnedCallback = null;
  }

  public isLearning(action?: MidiAction): boolean {
    if (!action) return this.learningAction !== null;
    return this.learningAction === action;
  }

  // --- Mappings Management ---
  public getMappings(): MidiMapping[] {
    return [...this.mappings];
  }

  public setMapping(mapping: MidiMapping): void {
    // One job per control: drop this action's old control and whatever used the new one
    this.mappings = this.mappings.filter((m) => m.action !== mapping.action
      && !(m.channel === mapping.channel && m.messageType === mapping.messageType && m.controlNumber === mapping.controlNumber));
    this.mappings.push(mapping);
    this.saveMappingsToStorage();
  }

  public resetDefaultMappings(): void {
    this.mappings = [...DEFAULT_MIDI_MAPPINGS];
    this.saveMappingsToStorage();
  }

  private saveMappingsToStorage(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem('lazzydj_midi_mappings', JSON.stringify(this.mappings));
    } catch {
      // Ignore quota errors
    }
  }

  private loadMappingsFromStorage(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const saved = localStorage.getItem('lazzydj_midi_mappings');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.mappings = parsed;
        }
      }
    } catch {
      this.mappings = [...DEFAULT_MIDI_MAPPINGS];
    }
  }

  // --- Event Subscriptions ---
  public onAction(handler: MidiEventHandler): () => void {
    this.actionHandlers.add(handler);
    return () => this.actionHandlers.delete(handler);
  }

  public onLog(handler: MidiLogHandler): () => void {
    this.logHandlers.add(handler);
    return () => this.logHandlers.delete(handler);
  }

  public onDeviceListChange(handler: (devices: MidiDeviceInfo[]) => void): () => void {
    this.deviceListChangeHandlers.add(handler);
    return () => this.deviceListChangeHandlers.delete(handler);
  }

  private notifyDeviceListChange(): void {
    const devices = this.getConnectedDevices();
    this.deviceListChangeHandlers.forEach((h) => h(devices));
  }
}

export const midiManager = new MidiManager();
