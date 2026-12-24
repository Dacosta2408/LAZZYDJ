import React, { useEffect, useState } from 'react';
import { Track } from '../../types';
import { Play, Disc, ArrowLeft, ArrowRight, Disc3 } from 'lucide-react';

interface CoverFlowCarouselProps {
  tracks: Track[];
  selectedTrackId: string | null;
  onSelectTrack: (track: Track) => void;
  onLoadTrackToDeck: (deckId: 'A' | 'B' | 'C' | 'D', track: Track) => void;
  isFourDeck?: boolean;
}

// Preset vibrant artistic album covers if track doesn't have custom art
const ALBUM_COVERS = [
  'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=700&h=700&fit=crop&q=80',
  'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=700&h=700&fit=crop&q=80',
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=700&h=700&fit=crop&q=80',
  'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=700&h=700&fit=crop&q=80',
  'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=700&h=700&fit=crop&q=80',
  'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=700&h=700&fit=crop&q=80',
  'https://images.unsplash.com/photo-1518609878373-06d740f60d8b?w=700&h=700&fit=crop&q=80',
];

export const CoverFlowCarousel: React.FC<CoverFlowCarouselProps> = ({
  tracks,
  selectedTrackId,
  onSelectTrack,
  onLoadTrackToDeck,
  isFourDeck = false,
}) => {
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!stage) return;
    const observer = new ResizeObserver(() => setBox({ width: stage.clientWidth, height: stage.clientHeight }));
    observer.observe(stage);
    return () => observer.disconnect();
  }, [stage]);

  // The covers grow with the space. Room is left for the reflection under each one
  const size = Math.round(Math.max(64, Math.min(box.height / 1.55, box.width * 0.6)));
  const scale = size / 80;

  if (tracks.length === 0) return null;

  // With nothing picked yet, start in the middle so both sides have covers
  const found = tracks.findIndex((t) => t.id === selectedTrackId);
  const selectedIndex = found >= 0 ? found : Math.floor((tracks.length - 1) / 2);
  const activeTrack = tracks[selectedIndex] || tracks[0];

  const handlePrev = () => {
    const nextIdx = Math.max(0, selectedIndex - 1);
    onSelectTrack(tracks[nextIdx]);
  };

  const handleNext = () => {
    const nextIdx = Math.min(tracks.length - 1, selectedIndex + 1);
    onSelectTrack(tracks[nextIdx]);
  };

  return (
    <div 
      id="coverflow-3d-carousel"
      className="relative w-full flex-1 min-h-0 bg-gradient-to-b from-[#0e121a] to-[#080a0f] border-b border-slate-800/80 overflow-hidden flex flex-col items-center justify-center select-none"
    >
      {/* 3D Stage Container */}
      <div 
        ref={setStage}
        className="w-full flex-1 min-h-0 flex items-center justify-center relative overflow-hidden"
        style={{ perspective: `${700 * scale}px` }}
      >
        {tracks.map((track, idx) => {
          const offset = idx - selectedIndex;
          // Only render +/- 4 visible items for optimal performance
          if (Math.abs(offset) > 4) return null;

          const isCenter = offset === 0;
          const translateX = offset * 70 * scale; // Spacing in pixels
          const rotateY = isCenter ? 0 : offset < 0 ? 38 : -38;
          const translateZ = (isCenter ? 30 : -Math.abs(offset) * 35) * scale;
          const zIndex = 20 - Math.abs(offset);
          const opacity = isCenter ? 1 : Math.max(0.35, 1 - Math.abs(offset) * 0.2);

          const coverUrl = ALBUM_COVERS[idx % ALBUM_COVERS.length];

          return (
            <div
              key={track.id}
              onClick={() => onSelectTrack(track)}
              onDoubleClick={() => onLoadTrackToDeck('A', track)}
              className="absolute cursor-pointer transition-all duration-300 ease-out flex flex-col items-center"
              style={{
                transform: `translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg) scale(${isCenter ? 1.05 : 0.88})`,
                zIndex,
                opacity,
              }}
            >
              {/* Cover Art Card */}
              <div 
                style={{ width: size, height: size }}
                className={`rounded-md overflow-hidden relative shadow-2xl transition-shadow ${
                  isCenter 
                    ? 'ring-2 ring-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.4)]' 
                    : 'border border-slate-700/80'
                }`}
              >
                <img
                  src={coverUrl}
                  alt={track.title}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  loading="lazy"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20" />
                
                {/* Vinyl label center overlay */}
                <div className="absolute bottom-1 right-1">
                  <div className="w-3.5 h-3.5 rounded-full bg-slate-900/90 border border-slate-700 flex items-center justify-center">
                    <Disc3 className="w-2.5 h-2.5 text-cyan-400" />
                  </div>
                </div>
              </div>

              {/* CoverFlow Glossy Reflection Underneath */}
              <div 
                style={{ width: size, height: size * 0.35 }}
                className="overflow-hidden mt-0.5 opacity-25 pointer-events-none transform -scale-y-100 blur-[0.6px]"
              >
                <img
                  src={coverUrl}
                  alt=""
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          );
        })}

        {/* Carousel Navigation Buttons */}
        <button
          onClick={handlePrev}
          disabled={selectedIndex === 0}
          className="absolute left-2 top-1/2 -translate-y-1/2 z-30 p-1.5 rounded-full bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-slate-700 disabled:opacity-20 transition-all"
          title="Previous Track (CoverFlow)"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleNext}
          disabled={selectedIndex === tracks.length - 1}
          className="absolute right-2 top-1/2 -translate-y-1/2 z-30 p-1.5 rounded-full bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-slate-700 disabled:opacity-20 transition-all"
          title="Next Track (CoverFlow)"
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Active Track Banner & Quick Load Action Buttons */}
      {activeTrack && (
        <div className="w-full shrink-0 px-3 py-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 font-mono text-xs bg-slate-950/60 border-t border-slate-800/60 z-20">
          <div className="w-full min-w-0 flex items-center justify-center gap-2">
            <span className="text-white font-bold text-sm truncate min-w-0">
              {activeTrack.title}
            </span>
            <span className="text-slate-400 truncate min-w-0">
              {activeTrack.artist}
            </span>
            <span className="text-cyan-400 font-bold text-[11px] shrink-0 whitespace-nowrap bg-cyan-950/60 px-1.5 py-0.2 rounded border border-cyan-500/30">
              {activeTrack.bpm} BPM
            </span>
            <span className="text-amber-400 font-bold text-[11px] shrink-0 whitespace-nowrap bg-amber-950/60 px-1.5 py-0.2 rounded border border-amber-500/30">
              {activeTrack.camelotKey}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => onLoadTrackToDeck('A', activeTrack)}
              className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-cyan-600 hover:bg-cyan-500 text-slate-950 transition-colors shadow-sm"
              title="Load to Deck 1 (A)"
            >
              DECK 1
            </button>
            <button
              onClick={() => onLoadTrackToDeck('B', activeTrack)}
              className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-orange-600 hover:bg-orange-500 text-slate-950 transition-colors shadow-sm"
              title="Load to Deck 2 (B)"
            >
              DECK 2
            </button>
            {isFourDeck && (
              <>
                <button
                  onClick={() => onLoadTrackToDeck('C', activeTrack)}
                  className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-600 hover:bg-emerald-500 text-slate-950 transition-colors shadow-sm"
                  title="Load to Deck 3 (C)"
                >
                  DECK 3
                </button>
                <button
                  onClick={() => onLoadTrackToDeck('D', activeTrack)}
                  className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-purple-600 hover:bg-purple-500 text-slate-950 transition-colors shadow-sm"
                  title="Load to Deck 4 (D)"
                >
                  DECK 4
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
