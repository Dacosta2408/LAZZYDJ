// The Settings window: sound, decks, auto mix and appearance.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import type { AutomixConfig } from '../audio/automixEngine';
import { DEFAULT_SETTINGS, Settings, updateSettings, useSettings } from '../utils/settings';
import { setWaveStyle, useWaveStyle } from './waveform';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  automixConfig: AutomixConfig;
  onAutomixChange: (change: Settings['automix']) => void;
  onResetLayout: () => void;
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

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, automixConfig, onAutomixChange, onResetLayout }) => {
  const settings = useSettings();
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

        <div className="st-columns">
          <section>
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
            <Choice label="Crossfader feel" value={settings.crossfaderCurve} options={[['logarithmic', 'Smooth'], ['linear', 'Even'], ['exponential', 'Sharp']]} onChange={chooseCurve} />
            <Choice label="Fade button length (beats)" value={settings.fadeBeats} options={[[4, '4'], [8, '8'], [16, '16'], [32, '32']]} onChange={(fadeBeats) => updateSettings({ fadeBeats })} />

            <h3>Decks</h3>
            <Choice label="Tempo slider range (%)" value={settings.tempoRange} options={[[8, '8'], [16, '16'], [50, '50']]} onChange={(tempoRange) => updateSettings({ tempoRange })} />
            <Choice label="Key lock on all decks" value={settings.keyLock} options={ON_OFF} onChange={(keyLock) => updateSettings({ keyLock })} />
          </section>

          <section>
            <h3>Auto mix</h3>
            <Choice label="Transition" value={automixConfig.transitionMode} options={[['SMOOTH', 'Smooth'], ['CUT', 'Cut'], ['MASHUP', 'Mashup'], ['ECHO', 'Echo']]} onChange={(transitionMode) => onAutomixChange({ transitionMode })} />
            <Choice label="Mix length (bars)" value={automixConfig.phraseLengthBars} options={[[8, '8'], [16, '16'], [32, '32'], [64, '64']]} onChange={(phraseLengthBars) => onAutomixChange({ phraseLengthBars })} />
            <Choice label="Match tempo" value={automixConfig.syncTempo} options={ON_OFF} onChange={(syncTempo) => onAutomixChange({ syncTempo })} />
            <Choice label="Prefer matching keys" value={automixConfig.harmonicMixing} options={ON_OFF} onChange={(harmonicMixing) => onAutomixChange({ harmonicMixing })} />
            <Choice label="Swap bass halfway" value={automixConfig.autoEqBassSwap} options={ON_OFF} onChange={(autoEqBassSwap) => onAutomixChange({ autoEqBassSwap })} />

            <h3>Screen and window</h3>
            <Choice label="Waveform style" value={waveStyle} options={[['glow', 'Glow'], ['spikes', 'Spikes']]} onChange={setWaveStyle} />
            <Choice label="Top waveforms" value={settings.showWaveforms} options={[[true, 'Show'], [false, 'Hide']]} onChange={(showWaveforms) => updateSettings({ showWaveforms })} />
            <Choice label="Ask before closing while playing" value={settings.askBeforeClose} options={ON_OFF} onChange={(askBeforeClose) => updateSettings({ askBeforeClose })} />
          </section>
        </div>

        <div className="st-foot">
          <button id="btn-settings-layout" type="button" className="dk-btn" onClick={onResetLayout}>Reset deck and library sizes</button>
          <button
            id="btn-settings-defaults"
            type="button"
            className="dk-btn"
            onClick={() => {
              const { automix: _automix, ...rest } = DEFAULT_SETTINGS;
              updateSettings({ ...rest, automix: {} });
              chooseCurve(rest.crossfaderCurve);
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
