import React, { useState } from 'react';
import { AutoMixConfig, DeckState } from '../types';
import { VerticalDualWaveform } from './VerticalDualWaveform';
import { 
  Headphones, 
  Sparkles, 
  ArrowRightLeft, 
  Play, 
  Square, 
  Volume2, 
  Sliders, 
  Layers,
  RotateCcw
} from 'lucide-react';

interface MixerSectionProps {
  deckA: DeckState;
  deckB: DeckState;
  crossfader: number;
  onCrossfaderChange: (val: number) => void;
  automix: AutoMixConfig;
  onUpdateAutomix?: (partial: Partial<AutoMixConfig>) => void;
  onTriggerAutomixTransition: () => void;
  onCancelAutomixTransition: () => void;
  onEqChange: (deckId: 'A' | 'B', band: 'high' | 'mid' | 'low', val: number) => void;
  onFilterChange: (deckId: 'A' | 'B', val: number) => void;
  onGainChange: (deckId: 'A' | 'B', val: number) => void;
  onVolumeChange: (deckId: 'A' | 'B', val: number) => void;
  onSeekDeckA: (time: number) => void;
  onSeekDeckB: (time: number) => void;
  onStemMuteToggle?: (deckId: 'A' | 'B', stem: 'drums' | 'bass' | 'vocals') => void;
  onStemSoloToggle?: (deckId: 'A' | 'B', stem: 'drums' | 'bass' | 'vocals') => void;
  onCloneDeck?: (from: 'A' | 'B', to: 'A' | 'B') => void;
}

export const MixerSection: React.FC<MixerSectionProps> = ({
  deckA,
  deckB,
  crossfader,
  onCrossfaderChange,
  automix,
  onTriggerAutomixTransition,
  onCancelAutomixTransition,
  onEqChange,
  onFilterChange,
  onGainChange,
  onVolumeChange,
  onSeekDeckA,
  onSeekDeckB,
  onStemMuteToggle,
  onStemSoloToggle,
  onCloneDeck,
}) => {
  const [activeTab, setActiveTab] = useState<'MIXER' | 'VIDEO' | 'SCRATCH' | 'MASTER'>('MIXER');
  const [pflA, setPflA] = useState(false);
  const [pflB, setPflB] = useState(false);
  const [showStems, setShowStems] = useState(false);

  return (
    <div 
      id="central-mixer-hub"
      className="w-full xl:w-72 bg-[#10131b] border border-slate-800 rounded-lg p-2 flex flex-col gap-1.5 shadow-2xl shrink-0 font-mono select-none"
    >
      {/* 1. Mixer Header Tabs (MIXER, VIDEO, SCRATCH, MASTER) */}
      <div className="flex items-center justify-between pb-1 border-b border-slate-800">
        <div className="flex items-center gap-1">
          {(['MIXER', 'VIDEO', 'SCRATCH', 'MASTER'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-2 py-0.5 rounded text-[9px] font-bold tracking-wider transition-colors ${
                activeTab === tab
                  ? 'bg-slate-700 text-white shadow-xs border border-slate-600'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Stem Quick Toggle */}
        <button
          onClick={() => setShowStems(!showStems)}
          className={`px-1.5 py-0.5 rounded text-[8px] font-extrabold border transition-colors ${
            showStems ? 'bg-cyan-500 text-slate-950 border-cyan-400' : 'bg-slate-900 text-slate-400 border-slate-800'
          }`}
          title="Toggle Stem Isolation Controls"
        >
          STEMS
        </button>
      </div>

      {/* 2. Main 2-Channel DJ Mixer Body with Vertical Waveforms in Center */}
      <div className="flex items-stretch justify-between gap-1">
        {/* Channel 1 (Deck A) Strip */}
        <div className="flex-1 flex flex-col items-center gap-1.5 bg-[#0b0e15] p-1.5 rounded border border-slate-800/80">
          <div className="text-[10px] font-black text-cyan-400 tracking-wider">CH 1</div>

          {/* GAIN Knob */}
          <div className="flex flex-col items-center">
            <span className="text-[8px] text-slate-400 uppercase">GAIN</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={deckA.gain}
              onChange={(e) => onGainChange('A', parseFloat(e.target.value))}
              className="w-10 h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-cyan-400"
            />
          </div>

          {/* 3-Band Equalizer (HIGH, MID, LOW) */}
          <div className="flex flex-col items-center gap-1 w-full">
            <div className="w-full flex items-center justify-between text-[8px]">
              <span className="text-slate-400">HI</span>
              <span className="text-cyan-400">{deckA.eqHigh > 0 ? `+${deckA.eqHigh}` : deckA.eqHigh}</span>
            </div>
            <input
              type="range"
              min="-26"
              max="6"
              step="0.5"
              value={deckA.eqHigh}
              onChange={(e) => onEqChange('A', 'high', parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-cyan-400"
            />

            <div className="w-full flex items-center justify-between text-[8px]">
              <span className="text-slate-400">MID</span>
              <span className="text-cyan-400">{deckA.eqMid > 0 ? `+${deckA.eqMid}` : deckA.eqMid}</span>
            </div>
            <input
              type="range"
              min="-26"
              max="6"
              step="0.5"
              value={deckA.eqMid}
              onChange={(e) => onEqChange('A', 'mid', parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-cyan-400"
            />

            <div className="w-full flex items-center justify-between text-[8px]">
              <span className="text-slate-400">LOW</span>
              <span className="text-cyan-400">{deckA.eqLow > 0 ? `+${deckA.eqLow}` : deckA.eqLow}</span>
            </div>
            <input
              type="range"
              min="-26"
              max="6"
              step="0.5"
              value={deckA.eqLow}
              onChange={(e) => onEqChange('A', 'low', parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-cyan-400"
            />
          </div>

          {/* FILTER Knob */}
          <div className="flex flex-col items-center w-full pt-1 border-t border-slate-800/80">
            <span className="text-[8px] text-slate-400">FILTER</span>
            <input
              type="range"
              min="-100"
              max="100"
              step="1"
              value={deckA.filter}
              onChange={(e) => onFilterChange('A', parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-cyan-400"
            />
          </div>

          {/* Headphone Cue (PFL) */}
          <button
            onClick={() => setPflA(!pflA)}
            className={`p-1 rounded text-[9px] border transition-colors ${
              pflA ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-300' : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
            title="Headphone Cue Channel 1"
          >
            <Headphones className="w-3 h-3" />
          </button>

          {/* Channel Level Fader & VU Meter */}
          <div className="flex items-center gap-1.5 h-20 pt-1">
            {/* LED VU Meter */}
            <div className="flex flex-col gap-0.5 h-16 w-1.5 justify-end">
              {[...Array(8)].map((_, i) => (
                <div
                  key={i}
                  className={`w-full h-1.5 rounded-xs ${
                    i > 5 ? 'bg-red-500' : i > 4 ? 'bg-amber-400' : 'bg-cyan-400'
                  } ${deckA.isPlaying && deckA.volume > (7 - i) * 0.12 ? 'opacity-100' : 'opacity-20'}`}
                />
              ))}
            </div>

            {/* Vertical Channel Fader */}
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={deckA.volume}
              onChange={(e) => onVolumeChange('A', parseFloat(e.target.value))}
              className="pitch-slider w-16 -rotate-90 bg-slate-800 h-1.5 rounded cursor-pointer accent-cyan-400"
            />
          </div>
        </div>

        {/* Center: Vertical Dual Waveform & Deck Sync Controls */}
        <div className="flex flex-col items-center justify-between gap-1 py-0.5">
          {/* Clone Deck Button */}
          <button
            onClick={() => onCloneDeck?.('A', 'B')}
            className="w-full px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[8px] text-slate-400 hover:text-slate-200 font-bold tracking-tight text-center"
            title="Clone Track & Position from Deck A to Deck B"
          >
            ⟵ CLONE ⟶
          </button>

          {/* Iconic Dual Vertical Scrolling Waveforms */}
          <VerticalDualWaveform
            deckA={deckA}
            deckB={deckB}
            onSeekDeckA={onSeekDeckA}
            onSeekDeckB={onSeekDeckB}
            height={200}
          />

          {/* Automix Transition Trigger */}
          <button
            onClick={automix.activeTransition ? onCancelAutomixTransition : onTriggerAutomixTransition}
            className={`w-full py-1 rounded text-[9px] font-black border transition-all ${
              automix.activeTransition
                ? 'bg-purple-600 text-white border-purple-400 shadow-[0_0_12px_#a855f7] animate-pulse'
                : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border-slate-700'
            }`}
            title="Trigger Intelligent Automix Blend"
          >
            {automix.activeTransition ? 'ABORT' : 'AUTOMIX'}
          </button>
        </div>

        {/* Channel 2 (Deck B) Strip */}
        <div className="flex-1 flex flex-col items-center gap-1.5 bg-[#0b0e15] p-1.5 rounded border border-slate-800/80">
          <div className="text-[10px] font-black text-orange-400 tracking-wider">CH 2</div>

          {/* GAIN Knob */}
          <div className="flex flex-col items-center">
            <span className="text-[8px] text-slate-400 uppercase">GAIN</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={deckB.gain}
              onChange={(e) => onGainChange('B', parseFloat(e.target.value))}
              className="w-10 h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-orange-500"
            />
          </div>

          {/* 3-Band Equalizer (HIGH, MID, LOW) */}
          <div className="flex flex-col items-center gap-1 w-full">
            <div className="w-full flex items-center justify-between text-[8px]">
              <span className="text-slate-400">HI</span>
              <span className="text-orange-400">{deckB.eqHigh > 0 ? `+${deckB.eqHigh}` : deckB.eqHigh}</span>
            </div>
            <input
              type="range"
              min="-26"
              max="6"
              step="0.5"
              value={deckB.eqHigh}
              onChange={(e) => onEqChange('B', 'high', parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-orange-500"
            />

            <div className="w-full flex items-center justify-between text-[8px]">
              <span className="text-slate-400">MID</span>
              <span className="text-orange-400">{deckB.eqMid > 0 ? `+${deckB.eqMid}` : deckB.eqMid}</span>
            </div>
            <input
              type="range"
              min="-26"
              max="6"
              step="0.5"
              value={deckB.eqMid}
              onChange={(e) => onEqChange('B', 'mid', parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-orange-500"
            />

            <div className="w-full flex items-center justify-between text-[8px]">
              <span className="text-slate-400">LOW</span>
              <span className="text-orange-400">{deckB.eqLow > 0 ? `+${deckB.eqLow}` : deckB.eqLow}</span>
            </div>
            <input
              type="range"
              min="-26"
              max="6"
              step="0.5"
              value={deckB.eqLow}
              onChange={(e) => onEqChange('B', 'low', parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-orange-500"
            />
          </div>

          {/* FILTER Knob */}
          <div className="flex flex-col items-center w-full pt-1 border-t border-slate-800/80">
            <span className="text-[8px] text-slate-400">FILTER</span>
            <input
              type="range"
              min="-100"
              max="100"
              step="1"
              value={deckB.filter}
              onChange={(e) => onFilterChange('B', parseFloat(e.target.value))}
              className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-orange-500"
            />
          </div>

          {/* Headphone Cue (PFL) */}
          <button
            onClick={() => setPflB(!pflB)}
            className={`p-1 rounded text-[9px] border transition-colors ${
              pflB ? 'bg-orange-500 text-white font-bold border-orange-300' : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
            title="Headphone Cue Channel 2"
          >
            <Headphones className="w-3 h-3" />
          </button>

          {/* Channel Level Fader & VU Meter */}
          <div className="flex items-center gap-1.5 h-20 pt-1">
            {/* LED VU Meter */}
            <div className="flex flex-col gap-0.5 h-16 w-1.5 justify-end">
              {[...Array(8)].map((_, i) => (
                <div
                  key={i}
                  className={`w-full h-1.5 rounded-xs ${
                    i > 5 ? 'bg-red-500' : i > 4 ? 'bg-amber-400' : 'bg-orange-400'
                  } ${deckB.isPlaying && deckB.volume > (7 - i) * 0.12 ? 'opacity-100' : 'opacity-20'}`}
                />
              ))}
            </div>

            {/* Vertical Channel Fader */}
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={deckB.volume}
              onChange={(e) => onVolumeChange('B', parseFloat(e.target.value))}
              className="pitch-slider w-16 -rotate-90 bg-slate-800 h-1.5 rounded cursor-pointer accent-orange-500"
            />
          </div>
        </div>
      </div>

      {/* 3. Stem Isolation Drawer (Optional popup/drawer to retain full stem isolation) */}
      {showStems && (
        <div className="p-1.5 bg-[#080b10] border border-cyan-500/30 rounded flex flex-col gap-1 text-[9px]">
          <div className="flex items-center justify-between text-slate-400 font-bold">
            <span>REAL-TIME STEMS ISOLATION</span>
            <span className="text-cyan-400">AI DSP</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {/* Deck A Stems */}
            <div className="flex items-center justify-between bg-slate-900/80 p-1 rounded">
              <span className="text-cyan-400 font-bold">DECK 1</span>
              <div className="flex items-center gap-1">
                {(['drums', 'bass', 'vocals'] as const).map((stem) => (
                  <button
                    key={stem}
                    onClick={() => onStemMuteToggle?.('A', stem)}
                    className={`px-1 py-0.2 rounded uppercase font-bold text-[8px] ${
                      deckA.stems[`${stem}Mute`] ? 'bg-rose-900 text-rose-200 line-through' : 'bg-slate-800 text-slate-200'
                    }`}
                  >
                    {stem[0]}
                  </button>
                ))}
              </div>
            </div>

            {/* Deck B Stems */}
            <div className="flex items-center justify-between bg-slate-900/80 p-1 rounded">
              <span className="text-orange-400 font-bold">DECK 2</span>
              <div className="flex items-center gap-1">
                {(['drums', 'bass', 'vocals'] as const).map((stem) => (
                  <button
                    key={stem}
                    onClick={() => onStemMuteToggle?.('B', stem)}
                    className={`px-1 py-0.2 rounded uppercase font-bold text-[8px] ${
                      deckB.stems[`${stem}Mute`] ? 'bg-rose-900 text-rose-200 line-through' : 'bg-slate-800 text-slate-200'
                    }`}
                  >
                    {stem[0]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Master Crossfader at bottom with Quick Snap Cut buttons */}
      <div className="flex flex-col gap-1 pt-1 border-t border-slate-800">
        <div className="flex items-center justify-between text-[8px] text-slate-400">
          <button 
            onClick={() => onCrossfaderChange(-1)} 
            className="hover:text-cyan-400 font-bold cursor-pointer"
          >
            A (100%)
          </button>
          <button 
            onClick={() => onCrossfaderChange(0)} 
            className="hover:text-white font-bold cursor-pointer"
          >
            CENTER
          </button>
          <button 
            onClick={() => onCrossfaderChange(1)} 
            className="hover:text-orange-400 font-bold cursor-pointer"
          >
            B (100%)
          </button>
        </div>

        <div className="relative flex items-center">
          <input
            id="master-crossfader"
            type="range"
            min="-1"
            max="1"
            step="0.01"
            value={crossfader}
            onChange={(e) => onCrossfaderChange(parseFloat(e.target.value))}
            className="w-full h-2.5 bg-slate-950 rounded appearance-none cursor-pointer border border-slate-800 accent-white"
            title={`Crossfader: ${crossfader < 0 ? `Deck A (${Math.round(Math.abs(crossfader) * 100)}%)` : crossfader > 0 ? `Deck B (${Math.round(crossfader * 100)}%)` : 'Center'}`}
          />
          {/* Center detent mark */}
          <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-slate-500 pointer-events-none -translate-x-1/2" />
        </div>
      </div>
    </div>
  );
};
