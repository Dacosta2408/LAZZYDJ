// Records what you hear and saves it as one file. Stopping the recording leaves the music playing.
import React, { useEffect, useState } from 'react';
import { Square } from 'lucide-react';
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

  const start = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur(); // so the space bar keeps working the decks
    audioEngine.startRecording();
    setOn(true);
  };

  const stop = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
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
    <div className="rec-group">
      <button id="btn-record" type="button" className={`rec-btn ${on ? 'rec-btn--on' : ''}`} onClick={start} disabled={on} title={on ? 'Recording your mix' : 'Record your mix'}>
        <i aria-hidden="true" />
        <span>{on ? clock(Math.floor((Date.now() - audioEngine.recordingStartedAt) / 1000)) : 'REC'}</span>
      </button>
      <button id="btn-record-stop" type="button" className="rec-btn rec-stop" onClick={stop} disabled={!on} title="Stop recording and save it. The music keeps playing">
        <Square aria-hidden="true" />
        <span>STOP REC</span>
      </button>
    </div>
  );
};
