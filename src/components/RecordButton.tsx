// Records what you hear and saves it as one file.
import React, { useEffect, useState } from 'react';
import { audioEngine } from '../audio/audioEngine';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export const RecordButton: React.FC = () => {
  const [on, setOn] = useState(() => audioEngine.isRecording());
  const [, tick] = useState(0);

  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, [on]);

  const toggle = async () => {
    if (!audioEngine.isRecording()) {
      audioEngine.startRecording();
      setOn(true);
      return;
    }
    const result = await audioEngine.stopRecording();
    setOn(false);
    if (!result) return;
    const now = new Date();
    const two = (n: number) => String(n).padStart(2, '0');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(result.blob);
    link.download = `LazzyDJ-mix-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}.${result.extension}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  };

  return (
    <button id="btn-record" type="button" className={`rec-btn ${on ? 'rec-btn--on' : ''}`} onClick={toggle} aria-pressed={on} title={on ? 'Stop and save the recording' : 'Record your mix'}>
      <i aria-hidden="true" />
      <span>{on ? clock(Math.floor((Date.now() - audioEngine.recordingStartedAt) / 1000)) : 'REC'}</span>
    </button>
  );
};
