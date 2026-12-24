// Throws a random effect into the middle of each Auto Mix transition
import { useEffect, useState } from 'react';
import { audioEngine } from '../audio/audioEngine';
import { AutomixEngine } from '../audio/automixEngine';
import { FxName } from '../audio/fxRack';
import { getSettings } from '../utils/settings';

// Looper, noise, distort and crush are left out: they can spoil a mix
const CHOICES: FxName[] = ['echo', 'reverb', 'flanger', 'phaser', 'filter', 'delay', 'pingpong', 'gate', 'tremolo', 'build',
  'autofilter', 'highpass', 'lowpass', 'combo', 'crushecho', 'noisepulse', 'shepard'];

export function useAutoEffects(engine: AutomixEngine, enabled: boolean): FxName | null {
  const [name, setName] = useState<FxName | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let picked: FxName | null = null;
    let used = false;
    const off = () => {
      if (!picked) return;
      audioEngine.fx?.set(picked, false, 120);
      picked = null;
      setName(null);
    };
    const unsubscribe = [
      engine.on('transitionStart', () => { off(); used = false; }),
      engine.on('transitionProgress', (progress, event) => {
        if (progress >= 0.65) off();
        else if (progress >= 0.3 && !used) {
          // Never take over an effect that was switched on by hand
          const free = CHOICES.filter((fx) => !audioEngine.fx?.isOn(fx) && !getSettings().effectsOff.includes(fx));
          picked = free[Math.floor(Math.random() * free.length)] ?? null;
          used = true;
          if (picked) audioEngine.fx?.set(picked, true, event.bpm);
          setName(picked);
        }
      }),
      engine.on('transitionEnd', off),
      engine.on('stateChange', (state) => { if (state === 'IDLE') off(); }),
    ];
    return () => { unsubscribe.forEach((u) => u()); off(); };
  }, [engine, enabled]);

  return name;
}
