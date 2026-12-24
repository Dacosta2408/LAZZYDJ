// How Auto Mix blends two songs part by part. Levels are [drums, bass, melody, vocals].

export type StemMixChoice = 'OFF' | 'SMART' | 'VOCAL' | 'BEAT' | 'ACAPELLA';
export type StemStyle = 'VOCAL' | 'BEAT' | 'ACAPELLA' | 'CLEAN';

export const STEM_STYLE_LABEL: Record<StemStyle, string> = {
  VOCAL: 'Vocal swap',
  BEAT: 'Beat swap',
  ACAPELLA: 'Acapella out',
  CLEAN: 'Clean handover',
};

/** 0 before `a`, 1 after `b`, a straight line in between */
const ramp = (p: number, a: number, b: number) => Math.max(0, Math.min(1, (p - a) / (b - a)));

/** Levels of the song going out and the song coming in, at progress 0 to 1 of the mix */
export function stemLevels(style: StemStyle, p: number): { out: number[]; in: number[] } {
  const off = (a: number, b: number) => 1 - ramp(p, a, b);
  const on = (a: number, b: number) => ramp(p, a, b);
  switch (style) {
    case 'VOCAL': // the old singer leaves before the new one starts
      return {
        out: [off(0.6, 0.8), off(0.48, 0.52), off(0.55, 0.85), off(0.3, 0.45)],
        in: [1, on(0.48, 0.52), on(0.2, 0.5), on(0.5, 0.6)],
      };
    case 'BEAT': // new drums first, then bass, then the rest
      return {
        out: [off(0.23, 0.27), off(0.48, 0.52), off(0.5, 0.75), off(0.4, 0.5)],
        in: [on(0.23, 0.27), on(0.48, 0.52), on(0.5, 0.75), on(0.7, 0.75)],
      };
    case 'ACAPELLA': // the old singer rides over the new beat
      return {
        out: [off(0.23, 0.27), off(0.23, 0.27), off(0.15, 0.35), off(0.75, 0.9)],
        in: [on(0.23, 0.27), on(0.23, 0.27), on(0.35, 0.6), on(0.9, 0.95)],
      };
    case 'CLEAN': // keys or tempos clash: the two songs' notes and beats never play together
      return {
        out: [off(0.48, 0.5), off(0.48, 0.5), off(0.2, 0.45), off(0.1, 0.3)],
        in: [on(0.5, 0.52), on(0.5, 0.52), on(0.6, 0.85), on(0.7, 0.8)],
      };
  }
}

export interface StemMixFacts {
  tempoMatched: boolean;
  keysMatch: boolean;
  outgoingSings: boolean;
  incomingSings: boolean;
}

/** The blend that suits this pair of songs */
export function pickStemStyle(choice: Exclude<StemMixChoice, 'OFF'>, facts: StemMixFacts): StemStyle {
  if (!facts.tempoMatched) return 'CLEAN';
  if (choice !== 'SMART') return choice;
  if (!facts.keysMatch) return 'CLEAN';
  if (facts.outgoingSings) return facts.incomingSings ? 'VOCAL' : 'ACAPELLA';
  return 'BEAT';
}
