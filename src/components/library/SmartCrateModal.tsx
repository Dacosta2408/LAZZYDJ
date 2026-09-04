import React, { useState, useMemo } from 'react';
import { Track, SmartCrateCriteria } from '../../types';
import { Zap, X, Check, Sliders, Music, Activity, Star, Layers } from 'lucide-react';

interface SmartCrateModalProps {
  isOpen: boolean;
  onClose: () => void;
  tracks: Track[];
  onCreateSmartCrate: (name: string, criteria: SmartCrateCriteria) => void;
}

export const SmartCrateModal: React.FC<SmartCrateModalProps> = ({
  isOpen,
  onClose,
  tracks,
  onCreateSmartCrate,
}) => {
  const [name, setName] = useState('');
  const [bpmEnabled, setBpmEnabled] = useState(true);
  const [minBpm, setMinBpm] = useState(124);
  const [maxBpm, setMaxBpm] = useState(128);

  const [genreEnabled, setGenreEnabled] = useState(false);
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [genreMatchText, setGenreMatchText] = useState('');

  const [keyEnabled, setKeyEnabled] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  const [ratingEnabled, setRatingEnabled] = useState(false);
  const [minRating, setMinRating] = useState(4);

  // Extract all distinct genres from existing library
  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    tracks.forEach((t) => {
      if (t.genre) {
        // split subgenres if any
        t.genre.split(/[\/,•]/).forEach((g) => {
          const trimmed = g.trim();
          if (trimmed) set.add(trimmed);
        });
        set.add(t.genre.trim());
      }
    });
    return Array.from(set);
  }, [tracks]);

  // Distinct Camelot keys in library
  const availableCamelotKeys = useMemo(() => {
    const set = new Set<string>();
    tracks.forEach((t) => {
      if (t.camelotKey) set.add(t.camelotKey);
    });
    return Array.from(set).sort();
  }, [tracks]);

  // Live preview of matching tracks
  const matchingTracks = useMemo(() => {
    return tracks.filter((t) => {
      // BPM filter
      if (bpmEnabled) {
        if (t.bpm < minBpm || t.bpm > maxBpm) return false;
      }
      // Genre filter
      if (genreEnabled) {
        let matchesGenre = false;
        const lowerGenre = (t.genre || '').toLowerCase();
        if (genreMatchText.trim() && lowerGenre.includes(genreMatchText.toLowerCase().trim())) {
          matchesGenre = true;
        }
        if (selectedGenres.length > 0 && selectedGenres.some((g) => lowerGenre.includes(g.toLowerCase()))) {
          matchesGenre = true;
        }
        if (!genreMatchText.trim() && selectedGenres.length === 0) {
          matchesGenre = true; // no sub-filter specified
        }
        if (!matchesGenre) return false;
      }
      // Key filter
      if (keyEnabled && selectedKeys.length > 0) {
        if (!selectedKeys.includes(t.camelotKey)) return false;
      }
      // Rating filter
      if (ratingEnabled) {
        if ((t.rating || 0) < minRating) return false;
      }
      return true;
    });
  }, [tracks, bpmEnabled, minBpm, maxBpm, genreEnabled, selectedGenres, genreMatchText, keyEnabled, selectedKeys, ratingEnabled, minRating]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim() || `⚡ Smart: ${bpmEnabled ? `${minBpm}-${maxBpm} BPM` : 'Crate'}`;
    const criteria: SmartCrateCriteria = {
      bpmEnabled,
      minBpm,
      maxBpm,
      genreEnabled,
      genres: selectedGenres,
      genreMatchText: genreMatchText.trim(),
      keyEnabled,
      camelotKeys: selectedKeys,
      minRatingEnabled: ratingEnabled,
      minRating,
    };
    onCreateSmartCrate(finalName, criteria);
    onClose();
  };

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const toggleKey = (k: string) => {
    setSelectedKeys((prev) =>
      prev.includes(k) ? prev.filter((item) => item !== k) : [...prev, k]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 font-mono">
      <div className="bg-[#0e1219] border border-slate-700/80 rounded-lg shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden text-xs text-slate-200">
        {/* Header */}
        <div className="px-4 py-3 bg-[#131822] border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/40">
              <Zap className="w-3.5 h-3.5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-amber-300 tracking-wider">CREATE SMART CRATE</h2>
              <p className="text-[10px] text-slate-400">
                Automatically populates and syncs tracks matching defined rule criteria
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
          {/* Crate Name */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-300">SMART CRATE NAME</label>
            <input
              type="text"
              placeholder="e.g. House Anthems (124-128 BPM)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-[#080a0f] border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              autoFocus
            />
          </div>

          {/* CRITERIA 1: BPM RANGE */}
          <div className="p-3 bg-[#080a0f] border border-slate-800 rounded-md flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={bpmEnabled}
                  onChange={(e) => setBpmEnabled(e.target.checked)}
                  className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
                />
                <span className="font-bold text-slate-200">BPM TEMPO RANGE FILTER</span>
              </label>
              {bpmEnabled && (
                <span className="px-2 py-0.5 rounded text-[10px] bg-amber-950/80 text-amber-300 border border-amber-800 font-bold">
                  {minBpm} - {maxBpm} BPM
                </span>
              )}
            </div>

            {bpmEnabled && (
              <div className="flex flex-col gap-2 pl-5 pt-1">
                <div className="grid grid-cols-2 gap-3 items-center">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400 w-16">MIN BPM:</span>
                    <input
                      type="number"
                      min={60}
                      max={220}
                      value={minBpm}
                      onChange={(e) => setMinBpm(Number(e.target.value))}
                      className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-center font-bold text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400 w-16">MAX BPM:</span>
                    <input
                      type="number"
                      min={60}
                      max={220}
                      value={maxBpm}
                      onChange={(e) => setMaxBpm(Number(e.target.value))}
                      className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-center font-bold text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Quick Presets */}
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  <span className="text-[9px] text-slate-500 uppercase">Presets:</span>
                  {[
                    { label: 'House (124-128)', min: 124, max: 128 },
                    { label: 'Techno (128-135)', min: 128, max: 135 },
                    { label: 'DnB (170-175)', min: 170, max: 175 },
                    { label: 'All Tempos', min: 70, max: 200 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setMinBpm(preset.min);
                        setMaxBpm(preset.max);
                      }}
                      className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] text-slate-300 transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* CRITERIA 2: GENRE FILTER */}
          <div className="p-3 bg-[#080a0f] border border-slate-800 rounded-md flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={genreEnabled}
                  onChange={(e) => setGenreEnabled(e.target.checked)}
                  className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
                />
                <span className="font-bold text-slate-200">GENRE TAG FILTER</span>
              </label>
            </div>

            {genreEnabled && (
              <div className="flex flex-col gap-2 pl-5 pt-1">
                <input
                  type="text"
                  placeholder="Filter by keyword (e.g. Tech, Techno, House, Disco)..."
                  value={genreMatchText}
                  onChange={(e) => setGenreMatchText(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />

                {availableGenres.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1 max-h-24 overflow-y-auto">
                    {availableGenres.map((g) => {
                      const isSel = selectedGenres.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => toggleGenre(g)}
                          className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                            isSel
                              ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                          }`}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* CRITERIA 3: HARMONIC CAMELOT KEY */}
          <div className="p-3 bg-[#080a0f] border border-slate-800 rounded-md flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={keyEnabled}
                  onChange={(e) => setKeyEnabled(e.target.checked)}
                  className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
                />
                <span className="font-bold text-slate-200">CAMELOT KEY FILTER</span>
              </label>
            </div>

            {keyEnabled && (
              <div className="flex flex-wrap gap-1.5 pl-5 pt-1">
                {availableCamelotKeys.map((k) => {
                  const isSel = selectedKeys.includes(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => toggleKey(k)}
                      className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border transition-colors ${
                        isSel
                          ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {k}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* CRITERIA 4: MINIMUM RATING */}
          <div className="p-3 bg-[#080a0f] border border-slate-800 rounded-md flex flex-col gap-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={ratingEnabled}
                onChange={(e) => setRatingEnabled(e.target.checked)}
                className="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"
              />
              <span className="font-bold text-slate-200">MINIMUM STAR RATING</span>
            </label>

            {ratingEnabled && (
              <div className="flex items-center gap-2 pl-5 pt-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setMinRating(star)}
                    className={`flex items-center gap-0.5 px-2 py-0.5 rounded border text-[10px] font-bold ${
                      minRating === star
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-900 text-slate-400 border-slate-800'
                    }`}
                  >
                    <span>{star}</span>
                    <Star className="w-2.5 h-2.5 fill-current" />
                    <span>+</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* LIVE MATCH PREVIEW */}
          <div className="p-3 bg-[#111622] border border-slate-700/80 rounded-md flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 font-bold text-slate-200">
                <Music className="w-3.5 h-3.5 text-amber-400" />
                <span>DYNAMIC MATCH PREVIEW</span>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                {matchingTracks.length} TRACKS MATCHING
              </span>
            </div>

            {matchingTracks.length === 0 ? (
              <p className="text-[10px] text-slate-500 italic">
                No tracks in your library currently match these criteria. Relax the BPM or genre filters.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto pt-1">
                {matchingTracks.map((t) => (
                  <span
                    key={t.id}
                    className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300 flex items-center gap-1"
                  >
                    <span className="text-white font-bold truncate max-w-[120px]">{t.title}</span>
                    <span className="text-[9px] text-amber-400">({t.bpm.toFixed(0)} BPM)</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Footer Submit */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded text-xs text-slate-400 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 shadow-md flex items-center gap-1.5 transition-colors"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>Create Smart Crate</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
