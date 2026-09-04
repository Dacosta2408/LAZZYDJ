import React, { useRef, useEffect } from 'react';

interface SeratoWaveformPreviewProps {
  waveformData: number[];
  accentColor?: string;
  duration: number;
  previewOffset?: number; // 0 to 1
  isPlayingPreview?: boolean;
  onScrubPreview?: (percent: number) => void;
  className?: string;
}

export const SeratoWaveformPreview: React.FC<SeratoWaveformPreviewProps> = ({
  waveformData,
  accentColor = '#06b6d4',
  duration,
  previewOffset = 0,
  isPlayingPreview = false,
  onScrubPreview,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Background track line
    ctx.fillStyle = '#11141c';
    ctx.fillRect(0, 0, width, height);

    // Center divider line
    ctx.strokeStyle = '#1e2430';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    const data = waveformData.length > 0 ? waveformData : [0.2, 0.4, 0.6, 0.5, 0.8, 0.3];
    const totalBars = data.length;
    const barWidth = Math.max(1, width / totalBars);

    // Render Serato 3-band frequency colored waveform
    for (let i = 0; i < totalBars; i++) {
      const x = i * barWidth;
      const val = data[i];
      const barHeight = Math.max(2, val * (height * 0.85));
      const y = (height - barHeight) / 2;

      // Serato 3-band color grading based on energy & position
      // Low energy = deep blue/indigo (bass), Mid energy = cyan/emerald (vocals/leads), High peaks = bright white/amber
      let strokeColor: string;
      if (val > 0.75) {
        strokeColor = '#ffffff'; // Transient high peak
      } else if (val > 0.5) {
        strokeColor = '#38bdf8'; // Mid frequency / lead
      } else if (val > 0.25) {
        strokeColor = '#0284c7'; // Low-mid punch
      } else {
        strokeColor = '#1d4ed8'; // Sub-bass body
      }

      ctx.fillStyle = strokeColor;
      ctx.fillRect(x, y, Math.max(1, barWidth - 0.5), barHeight);
    }

    // Cue point markers (Serato hot cues)
    // Cue 1 at 0%, Cue 2 at ~25%, Cue 3 at ~50%
    const cuePoints = [
      { pos: 0, color: '#06b6d4', label: '1' },
      { pos: 0.25, color: '#10b981', label: '2' },
      { pos: 0.5, color: '#f59e0b', label: '3' },
    ];

    cuePoints.forEach((cue) => {
      const cueX = cue.pos * width;
      ctx.fillStyle = cue.color;
      // Inverted triangle marker
      ctx.beginPath();
      ctx.moveTo(cueX - 3, 0);
      ctx.lineTo(cueX + 3, 0);
      ctx.lineTo(cueX, 4);
      ctx.closePath();
      ctx.fill();

      // Thin vertical guide line
      ctx.strokeStyle = `${cue.color}66`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cueX, 4);
      ctx.lineTo(cueX, height);
      ctx.stroke();
    });

    // Preview playhead if active
    if (isPlayingPreview && previewOffset > 0) {
      const playheadX = previewOffset * width;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, height);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(playheadX - 2, 0, 4, 3);
    }

    ctx.restore();
  }, [waveformData, accentColor, duration, previewOffset, isPlayingPreview]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onScrubPreview) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, clickX / rect.width));
    onScrubPreview(percent);
  };

  return (
    <div className={`relative h-6 rounded overflow-hidden border border-slate-800/80 group cursor-pointer ${className}`}>
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        className="w-full h-full block"
        title="Click to audition / preview from here"
      />
    </div>
  );
};
