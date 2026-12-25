// The Settings window: sound, decks, auto mix and appearance.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import type { AutomixConfig } from '../audio/automixEngine';
import { DEFAULT_SETTINGS, Settings, updateSettings, useSettings } from '../utils/settings';
import { FX_LIST } from '../audio/fxRack';
import { clearStems, useStems } from '../utils/stems';
import { setWaveStyle, useWaveStyle, WAVE_STYLES } from './waveform';
import { SHORTCUT_GROUPS } from '../utils/shortcuts';
import { useMidiController } from '../hooks/useMidiController';
import { MidiModal } from './MidiModal';
import { AboutPage, UpdatesPage } from './AboutPages';

export type SettingsPage = 'sound' | 'automix' | 'effects' | 'screen' | 'keyboard' | 'midi' | 'updates' | 'about';
const PAGES: Array<[SettingsPage, string]> = [
  ['sound', 'Sound and decks'],
  ['automix', 'Auto Mix'],
  ['effects', 'Effects'],
  ['screen', 'Screen'],
  ['keyboard', 'Keyboard'],
  ['midi', 'MIDI controller'],
  ['updates', 'Check for updates'],
  ['about', 'About'],
];

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  automixConfig: AutomixConfig;
  onAutomixChange: (change: Settings['automix']) => void;
  onResetLayout: () => void;
  page: SettingsPage;
  onPage: (page: SettingsPage) => void;
  midi: ReturnType<typeof useMidiController>;
}

function Choice<T extends string | number | boolean>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="st-row">
      <span>{label}</span>
      <div className="st-choices" role="group" aria-label={label}>
        {options.map(([option, text]) => (
          <button key={String(option)} type="button" className={`dk-btn ${value === option ? 'dk-on' : ''}`} aria-pressed={value === option} onClick={() => onChange(option)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const ON_OFF: Array<[boolean, string]> = [[true, 'On'], [false, 'Off']];

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, automixConfig, onAutomixChange, onResetLayout, page, onPage, midi }) => {
  const settings = useSettings();
  const stemBytes: number = (Object.values(useStems().saved) as number[]).reduce((sum, b) => sum + b, 0);
  const waveStyle = useWaveStyle();
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const canPickOutput = typeof (AudioContext.prototype as any).setSinkId === 'function';

  useEffect(() => {
    if (!isOpen) return;
    const list = () => {
      navigator.mediaDevices
        ?.enumerateDevices()
        .then((all) => setOutputs(all.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')))
        .catch(() => setOutputs([]));
    };
    list();
    navigator.mediaDevices?.addEventListener('devicechange', list);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      navigator.mediaDevices?.removeEventListener('devicechange', list);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const chooseCurve = (crossfaderCurve: Settings['crossfaderCurve']) => {
    updateSettings({ crossfaderCurve });
    audioEngine.crossfaderCurve = crossfaderCurve;
    audioEngine.updateCrossfader(audioEngine.getCrossfaderPosition());
  };

  return (
    <div className="st-back" onClick={onClose}>
      <div id="settings-window" className="st-window" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.stopPropagation()}>
        <div className="st-head">
          <strong>SETTINGS</strong>
          <button id="btn-settings-close" type="button" className="dk-btn" onClick={onClose} aria-label="Close settings"><X /></button>
        </div>

        <div className="st-body">
          <nav className="st-nav" aria-label="Settings pages">
            {PAGES.map(([id, name]) => (
              <button key={id} id={`st-tab-${id}`} type="button" className={`dk-btn ${page === id ? 'dk-on' : ''}`} aria-current={page === id ? 'page' : undefined} onClick={() => onPage(id)}>{name}</button>
            ))}
          </nav>
          <div className={`st-page ${page === 'effects' || page === 'midi' ? 'st-page--one' : ''}`} style={page === 'midi' ? { gridTemplateRows: '100%' } : undefined}>
          {page === 'sound' && (<>
            <section className="st-card">
              <h3>Sound</h3>
            <label className="st-row">
              <span>Speakers or headphones</span>
              <select id="st-output" value={settings.outputId} disabled={!canPickOutput} onChange={(e) => updateSettings({ outputId: e.target.value })}>
                <option value="">Same as Windows</option>
                {outputs.map((device, i) => (
                  <option key={device.deviceId} value={device.deviceId}>{device.label || `Sound output ${i + 1}`}</option>
                ))}
              </select>
            </label>
            <label className="st-row">
              <span>Song previews play on</span>
              <select id="st-preview-output" value={settings.previewOutputId} disabled={!canPickOutput} onChange={(e) => updateSettings({ previewOutputId: e.target.value })}>
                <option value="">With the mix</option>
                {outputs.map((device, i) => (
                  <option key={device.deviceId} value={device.deviceId}>{device.label || `Sound output ${i + 1}`}</option>
                ))}
              </select>
            </label>
            <Choice label="Crossfader feel" value={settings.crossfaderCurve} options={[['logarithmic', 'Smooth'], ['linear', 'Even'], ['exponential', 'Sharp']]} onChange={chooseCurve} />
            <Choice label="Fade button length (beats)" value={settings.fadeBeats} options={[[4, '4'], [8, '8'], [16, '16'], [32, '32']]} onChange={(fadeBeats) => updateSettings({ fadeBeats })} />
            </section>
            <section className="st-card">
              <h3>Decks</h3>
            <Choice label="Auto volume (songs equally loud)" value={settings.autoGain} options={ON_OFF} onChange={(autoGain) => { updateSettings({ autoGain }); audioEngine.applyAutoGain(); }} />
            <Choice label="Tempo slider range (%)" value={settings.tempoRange} options={[[8, '8'], [16, '16'], [50, '50']]} onChange={(tempoRange) => updateSettings({ tempoRange })} />
            <Choice label="Prepare stems when a song is loaded" value={settings.stemsOnLoad} options={ON_OFF} onChange={(stemsOnLoad) => updateSettings({ stemsOnLoad })} />
              <Choice label="Key lock on all decks" value={settings.keyLock} options={ON_OFF} onChange={(keyLock) => updateSettings({ keyLock })} />
            </section>
          </>)}
          {page === 'automix' && (
            <section className="st-card">
              <h3>Auto Mix</h3>
            <Choice label="Transition" value={automixConfig.transitionMode} options={[['SMOOTH', 'Smooth'], ['CUT', 'Cut'], ['MASHUP', 'Mashup'], ['ECHO', 'Echo']]} onChange={(transitionMode) => onAutomixChange({ transitionMode })} />
            <Choice label="Mix length (bars)" value={automixConfig.phraseLengthBars} options={[[8, '8'], [16, '16'], [32, '32'], [64, '64']]} onChange={(phraseLengthBars) => onAutomixChange({ phraseLengthBars })} />
            <Choice label="Match tempo" value={automixConfig.syncTempo} options={ON_OFF} onChange={(syncTempo) => onAutomixChange({ syncTempo })} />
            <Choice label="Prefer matching keys" value={automixConfig.harmonicMixing} options={ON_OFF} onChange={(harmonicMixing) => onAutomixChange({ harmonicMixing })} />
            <Choice label="Swap bass halfway" value={automixConfig.autoEqBassSwap} options={ON_OFF} onChange={(autoEqBassSwap) => onAutomixChange({ autoEqBassSwap })} />
            <Choice label="Stem mixing" value={automixConfig.stemMix} options={[['OFF', 'Off'], ['SMART', 'Smart'], ['VOCAL', 'Vocal'], ['BEAT', 'Beat'], ['ACAPELLA', 'Acapella']]} onChange={(stemMix) => onAutomixChange({ stemMix })} />
            <Choice label="After the last song" value={settings.queueEnd} options={[['repeat', 'Replay'], ['library', 'Library'], ['stop', 'Stop']]} onChange={(queueEnd) => updateSettings({ queueEnd })} />
            </section>
          )}
          {page === 'effects' && (
            <section className="st-card st-fx">
            <Choice label="Auto effects during Auto Mix" value={settings.autoEffects} options={ON_OFF} onChange={(autoEffects) => updateSettings({ autoEffects })} />
            <p>Choose which effects appear between the decks and can be picked by Auto Effects.</p>
            <div className="st-fx-grid">
              {FX_LIST.map((fx) => {
                const on = !settings.effectsOff.includes(fx.name);
                return (
                  <button key={fx.name} id={`st-fx-${fx.name}`} type="button" className={`dk-btn ${on ? 'dk-on' : ''}`} aria-pressed={on} onClick={() => updateSettings({ effectsOff: on ? [...settings.effectsOff, fx.name] : settings.effectsOff.filter((n) => n !== fx.name) })}>
                    <span>{fx.label}</span><b>{on ? 'ON' : 'OFF'}</b>
                  </button>
                );
              })}
            </div>
            <div className="st-choices">
              <button type="button" className="dk-btn" onClick={() => updateSettings({ effectsOff: [] })}>All on</button>
              <button type="button" className="dk-btn" onClick={() => updateSettings({ effectsOff: FX_LIST.map((fx) => fx.name) })}>All off</button>
            </div>
            </section>
          )}
          {page === 'screen' && (
            <section className="st-card">
              <h3>Screen and window</h3>
            <label className="st-row">
              <span>Waveform style</span>
              <select id="st-wave-style" value={waveStyle} onChange={(e) => setWaveStyle(e.target.value as typeof waveStyle)}>
                {WAVE_STYLES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </label>
            <Choice label="Top waveforms" value={settings.showWaveforms} options={[[true, 'Show'], [false, 'Hide']]} onChange={(showWaveforms) => updateSettings({ showWaveforms })} />
            <Choice label="Ask before closing while playing" value={settings.askBeforeClose} options={ON_OFF} onChange={(askBeforeClose) => updateSettings({ askBeforeClose })} />
            </section>
          )}
          {page === 'keyboard' && SHORTCUT_GROUPS.map((group) => (
            <section className="st-card" key={group.title}>
              <h3>{group.title}</h3>
              {group.keys.map(([key, action]) => (
                <div className="st-row st-key" key={key}><kbd>{key}</kbd><span>{action}</span></div>
              ))}
            </section>
          ))}
          {page === 'midi' && (
            <MidiModal
              embedded
              isOpen
              onClose={onClose}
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
          )}
          {page === 'updates' && <UpdatesPage />}
          {page === 'about' && <AboutPage />}
          </div>
        </div>

        <div className="st-foot">
          {stemBytes > 0 && <button type="button" id="st-clear-stems" className="dk-btn" onClick={() => window.confirm('Delete all saved stems? Your songs are not touched.') && clearStems()}>Clear saved stems ({(stemBytes / 1e9).toFixed(2)} GB)</button>}
          <button id="btn-settings-layout" type="button" className="dk-btn" onClick={onResetLayout}>Reset deck and library sizes</button>
          <button
            id="btn-settings-defaults"
            type="button"
            className="dk-btn"
            onClick={() => {
              const { automix: _automix, ...rest } = DEFAULT_SETTINGS;
              updateSettings({ ...rest, automix: {} });
              chooseCurve(rest.crossfaderCurve);
              audioEngine.applyAutoGain();
              onAutomixChange({ transitionMode: 'SMOOTH', phraseLengthBars: 16, syncTempo: true, harmonicMixing: true, autoEqBassSwap: true });
              setWaveStyle('glow');
            }}
          >
            Restore all defaults
          </button>
          <button type="button" className="dk-btn dk-on" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
};
