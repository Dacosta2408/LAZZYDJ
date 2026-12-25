// Effect buttons on screen and on a controller share these, so both show the same state
import { audioEngine } from './audioEngine';
import { FxName, ONE_SHOTS } from './fxRack';

export const FX_CHANGED = 'lazzydj-fx';
const changed = () => window.dispatchEvent(new Event(FX_CHANGED));

/** Brake is a one-off: the music winds down and stops. With echo, the last beat rings on. */
export function brakeEffect(withEcho: boolean, tempo: number) {
  const beat = 60 / tempo;
  if (withEcho && !audioEngine.fx?.isOn('echo')) {
    audioEngine.fx?.set('echo', true, tempo);
    window.setTimeout(() => audioEngine.fx?.set('echo', false, tempo), beat * 6000);
  }
  audioEngine.brake(beat * 2);
}

export function toggleEffect(name: FxName, tempo: number) {
  if (ONE_SHOTS.includes(name)) return brakeEffect(name === 'echobrake', tempo);
  audioEngine.fx?.set(name, !audioEngine.fx.isOn(name), tempo);
  changed();
}

export function allEffectsOff() {
  audioEngine.fx?.allOff();
  audioEngine.resetEffects();
  changed();
}
