import React from 'react';
import { CAMELOT_MAP, evaluateHarmonicMix } from '../../audio/analyzer';
import { Sparkles, Check, ArrowUpRight } from 'lucide-react';

interface CamelotKeyBadgeProps {
  camelotKey: string;
  musicalKey: string;
  deckAKey?: string;
  deckBKey?: string;
  showHarmonicIndicator?: boolean;
  size?: 'sm' | 'md';
}

export const CamelotKeyBadge: React.FC<CamelotKeyBadgeProps> = ({
  camelotKey,
  musicalKey,
  deckAKey,
  deckBKey,
  showHarmonicIndicator = true,
  size = 'md',
}) => {
  const keyInfo = CAMELOT_MAP[musicalKey] || { color: '#06b6d4', camelot: camelotKey };
  const badgeColor = keyInfo.color || '#38bdf8';

  // Evaluate against master deck (Deck A by default, or Deck B)
  const refKey = deckAKey || deckBKey || '';
  const matchResult = refKey ? evaluateHarmonicMix(refKey, camelotKey) : null;

  return (
    <div className="inline-flex items-center gap-1">
      <span
        className={`inline-flex items-center gap-1 font-bold font-mono rounded px-1.5 py-0.5 border select-none transition-transform hover:scale-105 ${
          size === 'sm' ? 'text-[10px]' : 'text-[11px]'
        }`}
        style={{
          backgroundColor: `${badgeColor}20`,
          borderColor: `${badgeColor}66`,
          color: badgeColor,
        }}
        title={`Key: ${musicalKey} • Camelot: ${camelotKey}`}
      >
        <span className="font-extrabold">{camelotKey}</span>
        <span className="opacity-70 text-[9px] font-normal">{musicalKey}</span>
      </span>

      {showHarmonicIndicator && matchResult && matchResult.status !== 'CLASH' && (
        <span
          className={`text-[9px] font-mono px-1 py-0.2 rounded border flex items-center gap-0.5 ${matchResult.badgeColor}`}
          title={`Harmonic compatibility with active deck (${refKey}): ${matchResult.description}`}
        >
          {matchResult.status === 'PERFECT' && <Check className="w-2.5 h-2.5 text-emerald-400" />}
          {matchResult.status === 'COMPATIBLE' && <Sparkles className="w-2.5 h-2.5 text-cyan-400" />}
          {matchResult.status === 'ENERGY_BOOST' && <ArrowUpRight className="w-2.5 h-2.5 text-amber-400" />}
          <span>{matchResult.status === 'PERFECT' ? 'MATCH' : matchResult.status === 'COMPATIBLE' ? 'HARMONIC' : '+ENERGY'}</span>
        </span>
      )}
    </div>
  );
};
