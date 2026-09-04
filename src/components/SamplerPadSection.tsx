import React, { useState } from 'react';
import { audioEngine } from '../audio/audioEngine';
import { SAMPLER_BANKS, SamplerPadDefinition, triggerSamplerSound } from '../audio/samplerSynth';
import { Volume2, Sliders } from 'lucide-react';
import { AutomixPanel } from './AutomixPanel';
import { Track } from '../types';

interface SamplerPadSectionProps {
  activeTab?: 'sampler' | 'automix' | 'stems';
  onSelectTab?: (tab: 'sampler' | 'automix' | 'stems') => void;
  availableTracks?: Track[];
}

export const SamplerPadSection: React.FC<SamplerPadSectionProps> = ({
  activeTab: controlledTab,
  onSelectTab,
  availableTracks = [],
}) => {
  const [internalTab, setInternalTab] = useState<'sampler' | 'automix' | 'stems'>('sampler');
  const activeTab = controlledTab !== undefined ? controlledTab : internalTab;

  const handleTabChange = (tab: 'sampler' | 'automix' | 'stems') => {
    setInternalTab(tab);
    onSelectTab?.(tab);
  };

  const [selectedBank, setSelectedBank] = useState<string>('Instruments...');
  const [samplerVolume, setSamplerVolume] = useState<number>(0.85);
  const [activePadId, setActivePadId] = useState<number | null>(null);

  const pads = SAMPLER_BANKS[selectedBank] || SAMPLER_BANKS['Instruments...'];

  const handlePadPress = (pad: SamplerPadDefinition) => {
    setActivePadId(pad.id);
    const ctx = audioEngine.getContext();
    triggerSamplerSound(ctx, pad, samplerVolume);

    setTimeout(() => {
      setActivePadId((prev) => (prev === pad.id ? null : prev));
    }, 140);
  };

  return (
    <div 
      id="performance-sampler-panel"
      className={`w-full ${activeTab === 'automix' ? 'md:w-84' : 'md:w-64'} bg-[#0d1017] border border-slate-800 rounded-lg p-2.5 flex flex-col gap-2 select-none shadow-xl shrink-0 font-mono transition-all duration-150`}
    >
      {activeTab === 'automix' ? (
        <div className="flex-1 flex flex-col">
          <AutomixPanel availableTracks={availableTracks} className="border-0 p-0 shadow-none bg-transparent" />
        </div>
      ) : activeTab === 'stems' ? (
        <div className="flex-1 flex flex-col justify-center items-center text-center p-4 text-slate-400">
          <div className="text-cyan-400 font-bold text-xs mb-1">STEMS ISOLATION</div>
          <div className="text-[11px] text-slate-500">
            Real-time Vocal, Bass, and Drum separation sliders are located in the central mixer channel strips.
          </div>
        </div>
      ) : (
        <>
          {/* Top Header: Bank Selector & Volume Slider */}
          <div className="flex flex-col gap-1.5 pb-2 border-b border-slate-800/80">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <select
                  id="sampler-bank-select"
                  value={selectedBank}
                  onChange={(e) => setSelectedBank(e.target.value)}
                  className="bg-[#141822] text-slate-200 border border-slate-700 rounded px-2 py-1 text-xs font-bold font-mono focus:outline-none focus:border-cyan-500 cursor-pointer"
                >
                  <option value="Instruments...">Instruments...</option>
                  <option value="DJ Sound FX">DJ Sound FX</option>
                </select>
              </div>

              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                <button 
                  className="p-1 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors"
                  title="Sampler Options"
                >
                  <Sliders className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Sampler Volume Slider */}
            <div className="flex items-center gap-2 px-1">
              <Volume2 className="w-3 h-3 text-slate-400 shrink-0" />
              <div className="flex-1 relative flex items-center">
                <input
                  id="sampler-volume-slider"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={samplerVolume}
                  onChange={(e) => setSamplerVolume(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-400"
                  title={`Sampler Volume: ${Math.round(samplerVolume * 100)}%`}
                />
              </div>
              <span className="text-[10px] text-emerald-400 font-bold w-6 text-right">
                {Math.round(samplerVolume * 100)}%
              </span>
            </div>
          </div>

          {/* 8 Colorful Performance Sampler Pads (4 rows x 2 columns) */}
          <div className="grid grid-cols-2 gap-1.5 flex-1 min-h-[220px]">
            {pads.map((pad) => {
              const isPressed = activePadId === pad.id;
              let bgClass = '';
              let textClass = 'text-slate-950 font-bold';
              let borderClass = '';

              if (pad.color === '#00ff66') {
                bgClass = isPressed ? 'bg-[#00ff66] shadow-[0_0_15px_#00ff66]' : 'bg-[#00e65c] hover:bg-[#00ff66]';
                borderClass = 'border-[#00cc52]';
              } else if (pad.color === '#ff7700') {
                bgClass = isPressed ? 'bg-[#ff8800] shadow-[0_0_15px_#ff7700]' : 'bg-[#ff7700] hover:bg-[#ff8800]';
                borderClass = 'border-[#e66a00]';
              } else if (pad.color === '#ff00cc') {
                bgClass = isPressed ? 'bg-[#ff00cc] shadow-[0_0_15px_#ff00cc]' : 'bg-[#e600b8] hover:bg-[#ff00cc]';
                borderClass = 'border-[#cc00a3] text-white';
              } else {
                bgClass = isPressed ? 'bg-cyan-400 shadow-[0_0_15px_#06b6d4]' : 'bg-cyan-500 hover:bg-cyan-400';
                borderClass = 'border-cyan-600';
              }

              return (
                <button
                  key={pad.id}
                  id={`sampler-pad-${pad.id}`}
                  onClick={() => handlePadPress(pad)}
                  className={`relative rounded-md p-2 flex flex-col justify-between items-start border transition-all duration-75 cursor-pointer select-none active:scale-[0.97] ${bgClass} ${borderClass} ${textClass} shadow-md`}
                >
                  <div className="w-full flex items-center justify-between text-[10px] opacity-80">
                    <span className="font-mono font-bold tracking-tight">PAD {pad.id}</span>
                    <div className={`w-2 h-2 rounded-full ${isPressed ? 'bg-white animate-ping' : 'bg-black/30'}`} />
                  </div>

                  <div className="text-xs font-extrabold tracking-wide text-left mt-1">
                    {pad.name}
                  </div>

                  <div className="w-full flex justify-end mt-1">
                    <span className="text-[9px] uppercase tracking-wider px-1 py-0.2 rounded bg-black/20 font-mono">
                      {pad.type}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Sideview / Tab Navigation at bottom */}
      <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/80 text-[10px] font-mono">
        <button
          onClick={() => handleTabChange('sampler')}
          className={`px-2 py-1 rounded transition-colors ${
            activeTab === 'sampler' ? 'bg-cyan-500/20 text-cyan-400 font-bold border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200 cursor-pointer'
          }`}
        >
          SAMPLER
        </button>
        <button
          onClick={() => handleTabChange('automix')}
          className={`px-2 py-1 rounded transition-colors ${
            activeTab === 'automix' ? 'bg-cyan-500/20 text-cyan-400 font-bold border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200 cursor-pointer'
          }`}
        >
          AUTOMIX
        </button>
        <button
          onClick={() => handleTabChange('stems')}
          className={`px-2 py-1 rounded transition-colors ${
            activeTab === 'stems' ? 'bg-cyan-500/20 text-cyan-400 font-bold border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200 cursor-pointer'
          }`}
        >
          STEMS
        </button>
      </div>
    </div>
  );
};
