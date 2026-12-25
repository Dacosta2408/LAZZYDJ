import React, { useState } from 'react';
import { 
  X, 
  Radio, 
  RefreshCw, 
  Sliders, 
  Activity, 
  Disc, 
  Volume2, 
  RotateCcw, 
  CheckCircle2, 
  AlertCircle 
} from 'lucide-react';
import { FX_LIST } from '../audio/fxRack';
import { MidiAction, MidiMapping, MidiDeviceInfo } from '../types';

interface MidiModalProps {
  isOpen: boolean;
  onClose: () => void;
  isSupported: boolean;
  isEnabled: boolean;
  devices: MidiDeviceInfo[];
  mappings: MidiMapping[];
  activeLearnAction: MidiAction | null;
  lastActivity: string | null;
  midiLogs: Array<{ timestamp: number; device: string; data: string; description: string }>;
  onConnect: () => Promise<boolean>;
  onStartLearn: (action: MidiAction) => void;
  onCancelLearn: () => void;
  onResetMappings: () => void;
  embedded?: boolean;
}

const ACTION_GROUPS: { group: string; actions: { action: MidiAction; label: string; icon: string }[] }[] = [
  {
    group: 'Deck A (Cyan)',
    actions: [
      { action: 'deckA.playPause', label: 'Play / Pause', icon: 'play' },
      { action: 'deckA.cue', label: 'Cue Point', icon: 'cue' },
      { action: 'deckA.sync', label: 'Beat Sync', icon: 'sync' },
      { action: 'deckA.pitch', label: 'Pitch Fader (CC)', icon: 'slider' },
      { action: 'deckA.jog', label: 'Jog Wheel Scratch / Nudge', icon: 'jog' },
    ],
  },
  {
    group: 'Deck B (Orange)',
    actions: [
      { action: 'deckB.playPause', label: 'Play / Pause', icon: 'play' },
      { action: 'deckB.cue', label: 'Cue Point', icon: 'cue' },
      { action: 'deckB.sync', label: 'Beat Sync', icon: 'sync' },
      { action: 'deckB.pitch', label: 'Pitch Fader (CC)', icon: 'slider' },
      { action: 'deckB.jog', label: 'Jog Wheel Scratch / Nudge', icon: 'jog' },
    ],
  },
  {
    group: 'Deck C (Green)',
    actions: [
      { action: 'deckC.playPause', label: 'Play / Pause', icon: 'play' },
      { action: 'deckC.cue', label: 'Cue Point', icon: 'cue' },
      { action: 'deckC.sync', label: 'Beat Sync', icon: 'sync' },
      { action: 'deckC.pitch', label: 'Pitch Fader (CC)', icon: 'slider' },
      { action: 'deckC.jog', label: 'Jog Wheel Scratch / Nudge', icon: 'jog' },
    ],
  },
  {
    group: 'Deck D (Purple)',
    actions: [
      { action: 'deckD.playPause', label: 'Play / Pause', icon: 'play' },
      { action: 'deckD.cue', label: 'Cue Point', icon: 'cue' },
      { action: 'deckD.sync', label: 'Beat Sync', icon: 'sync' },
      { action: 'deckD.pitch', label: 'Pitch Fader (CC)', icon: 'slider' },
      { action: 'deckD.jog', label: 'Jog Wheel Scratch / Nudge', icon: 'jog' },
    ],
  },
  {
    group: '4-Channel Mixer & Automix',
    actions: [
      { action: 'mixer.channelC.volume', label: 'CH 3 (Deck C) Volume', icon: 'volume' },
      { action: 'mixer.channelA.volume', label: 'CH 1 (Deck A) Volume', icon: 'volume' },
      { action: 'mixer.channelB.volume', label: 'CH 2 (Deck B) Volume', icon: 'volume' },
      { action: 'mixer.channelD.volume', label: 'CH 4 (Deck D) Volume', icon: 'volume' },
      { action: 'mixer.crossfader', label: 'Crossfader (Left/Right)', icon: 'crossfader' },
      { action: 'automix.start', label: 'Start Automix', icon: 'automix' },
      { action: 'automix.pauseResume', label: 'Pause / Resume Automix', icon: 'automix' },
      { action: 'automix.stop', label: 'Stop Automix', icon: 'automix' },
      { action: 'automix.skip', label: 'Skip Track', icon: 'automix' },
    ],
  },
];

// Hot cue and loop buttons are the same for every deck
(['A', 'B', 'C', 'D'] as const).forEach((deck, i) => {
  ACTION_GROUPS[i].actions.push(
    ...([1, 2, 3, 4] as const).map((n) => ({ action: `deck${deck}.hotcue${n}` as MidiAction, label: `Hot Cue ${n}`, icon: 'cue' })),
    { action: `deck${deck}.loop`, label: 'Loop On / Off', icon: 'sync' },
    { action: `deck${deck}.loopHalf`, label: 'Loop Half', icon: 'sync' },
    { action: `deck${deck}.loopDouble`, label: 'Loop Double', icon: 'sync' },
  );
});
(['A', 'B', 'C', 'D'] as const).forEach((deck, i) => {
  ACTION_GROUPS[i].actions.push(
    ...([['stemVocals', 'Stem: Vocals'], ['stemDrums', 'Stem: Drums'], ['stemBass', 'Stem: Bass'], ['stemMelody', 'Stem: Melody'], ['acapella', 'Acapella'], ['instrumental', 'Instrumental'], ['vocalEcho', 'Vocal Echo Out'], ['stemsAll', 'All Stems Back']] as const)
      .map(([name, label]) => ({ action: `deck${deck}.${name}` as MidiAction, label, icon: 'fx' })),
  );
});
ACTION_GROUPS.push({
  group: 'Effects',
  actions: [{ name: 'off', label: 'All effects off' }, ...FX_LIST].map((fx) => ({ action: `fx.${fx.name}` as MidiAction, label: fx.label, icon: 'fx' })),
});

export const MidiModal: React.FC<MidiModalProps> = ({
  isOpen,
  onClose,
  isSupported,
  isEnabled,
  devices,
  mappings,
  activeLearnAction,
  lastActivity,
  midiLogs,
  onConnect,
  onStartLearn,
  onCancelLearn,
  onResetMappings,
  embedded = false,
}) => {
  const [activeTab, setActiveTab] = useState<'mappings' | 'devices' | 'logs'>('mappings');

  if (!isOpen) return null;

  return (
    <div className={embedded ? 'st-midi' : 'fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 font-mono select-none'}>
      <div className={`bg-[#10131a] border border-slate-700 w-full rounded-xl shadow-2xl flex flex-col overflow-hidden ${embedded ? 'h-full' : 'max-w-3xl max-h-[85vh]'}`}>
        {/* Header */}
        <div className="p-3 bg-[#141822] border-b border-slate-700/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-sm font-black text-white tracking-wide flex items-center gap-2">
                MIDI CONTROLLER INTEGRATION
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-700">
                  WEB MIDI API
                </span>
              </h2>
              <p className="text-[10px] text-slate-400">
                Hardware mapping for 4 Decks, 4-Channel Mixer, and Automix
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isEnabled && isSupported && (
              <button
                onClick={onConnect}
                className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
              >
                Connect Controller
              </button>
            )}
            {!embedded && (
            <button
              onClick={onClose}
              className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            )}
          </div>
        </div>

        {/* Status Bar */}
        <div className="px-4 py-2 bg-[#0a0d13] border-b border-slate-800 flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  isEnabled ? (devices.length > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400') : 'bg-slate-600'
                }`}
              />
              <span className="font-bold text-slate-300">
                {!isSupported
                  ? 'Web MIDI Not Supported'
                  : !isEnabled
                  ? 'MIDI Disconnected'
                  : devices.length === 0
                  ? 'Ready (No Controllers Connected)'
                  : `${devices.length} Controller(s) Online`}
              </span>
            </div>

            {devices.map((d) => (
              <span
                key={d.id}
                className="px-1.5 py-0.5 bg-slate-800/90 text-cyan-300 text-[10px] rounded border border-slate-700 font-bold"
              >
                {d.name}
              </span>
            ))}
          </div>

          {lastActivity && (
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
              <Activity className="w-3 h-3 text-emerald-400 animate-pulse" />
              <span className="text-emerald-300 font-bold">{lastActivity}</span>
            </div>
          )}
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-1 px-4 pt-2 border-b border-slate-800 bg-[#0d1017]">
          <button
            onClick={() => setActiveTab('mappings')}
            className={`px-3 py-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'mappings'
                ? 'border-cyan-400 text-cyan-300 bg-slate-800/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Mappings & Learn ({mappings.length})
          </button>
          <button
            onClick={() => setActiveTab('devices')}
            className={`px-3 py-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'devices'
                ? 'border-cyan-400 text-cyan-300 bg-slate-800/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Connected Devices ({devices.length})
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'logs'
                ? 'border-cyan-400 text-cyan-300 bg-slate-800/50'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            MIDI Monitor ({midiLogs.length})
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeTab === 'mappings' && (
            <div className="space-y-4">
              {activeLearnAction && (
                <div className="p-3 bg-amber-950/90 border border-amber-500 rounded-lg flex items-center justify-between animate-pulse">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-amber-400" />
                    <div>
                      <div className="text-xs font-bold text-amber-200">
                        MIDI LEARN ACTIVE: Move knob, push button, or slide fader on your controller
                      </div>
                      <div className="text-[10px] text-amber-400">
                        Target Action: <span className="font-bold">{activeLearnAction}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={onCancelLearn}
                    className="px-2 py-1 bg-amber-900 hover:bg-amber-800 text-white rounded text-xs font-bold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Click "LEARN" on any control to map to your hardware.</span>
                <button
                  onClick={onResetMappings}
                  className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset to Standard Defaults
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ACTION_GROUPS.map((group) => (
                  <div
                    key={group.group}
                    className="bg-[#0c0f16] border border-slate-800 rounded-lg p-2.5 flex flex-col gap-1.5"
                  >
                    <div className="text-[11px] font-black text-slate-300 border-b border-slate-800 pb-1 flex items-center justify-between">
                      <span>{group.group}</span>
                    </div>

                    <div className="space-y-1">
                      {group.actions.map(({ action, label }) => {
                        const mapping = mappings.find((m) => m.action === action);
                        const isLearning = activeLearnAction === action;

                        return (
                          <div
                            key={action}
                            className={`flex items-center justify-between p-1.5 rounded text-xs transition-colors ${
                              isLearning
                                ? 'bg-amber-950/80 border border-amber-500'
                                : 'bg-[#121622] hover:bg-[#181e2e] border border-slate-800/80'
                            }`}
                          >
                            <div className="flex flex-col">
                              <span className="font-bold text-slate-200 text-[11px]">{label}</span>
                              <span className="text-[9px] text-slate-500 font-mono">
                                {mapping
                                  ? `${mapping.messageType.toUpperCase()} Ch:${mapping.channel} #${mapping.controlNumber}`
                                  : 'Unmapped'}
                              </span>
                            </div>

                            <button
                              onClick={() => {
                                if (isLearning) onCancelLearn();
                                else onStartLearn(action);
                              }}
                              className={`px-2 py-0.5 rounded text-[10px] font-black tracking-tight border transition-colors cursor-pointer ${
                                isLearning
                                  ? 'bg-amber-400 text-slate-950 border-amber-300 animate-pulse'
                                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white hover:border-slate-500'
                              }`}
                            >
                              {isLearning ? 'WAITING...' : 'LEARN'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'devices' && (
            <div className="space-y-3">
              {devices.length === 0 ? (
                <div className="p-8 text-center bg-[#0c0f16] border border-slate-800 rounded-lg text-slate-500 text-xs">
                  No MIDI devices detected. Plug in any USB DJ controller (Pioneer, Numark, Traktor, Denon, Hercules) and click "Connect Controller".
                </div>
              ) : (
                devices.map((device) => (
                  <div
                    key={device.id}
                    className="p-3 bg-[#0c0f16] border border-slate-800 rounded-lg flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-black text-white">{device.name}</div>
                      <div className="text-[10px] text-slate-400">
                        Manufacturer: {device.manufacturer} | State: {device.state} | Connection: {device.connection}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 bg-emerald-950 text-emerald-300 border border-emerald-700 rounded text-[10px] font-bold">
                      ACTIVE
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'logs' && (
            <div className="space-y-1 font-mono text-[10px] bg-[#07090e] p-2 rounded border border-slate-800 max-h-80 overflow-y-auto">
              {midiLogs.length === 0 ? (
                <div className="text-slate-600 text-center py-4">No incoming MIDI traffic recorded yet.</div>
              ) : (
                midiLogs.map((log, idx) => (
                  <div key={idx} className="flex items-center gap-3 py-0.5 border-b border-slate-900 text-slate-300">
                    <span className="text-slate-500">{new Date(log.timestamp).toLocaleTimeString()}</span>
                    <span className="text-cyan-400 font-bold">[{log.device}]</span>
                    <span className="text-amber-400 font-mono">{log.data}</span>
                    <span className="text-slate-300">{log.description}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
