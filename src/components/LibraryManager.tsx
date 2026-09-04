import React, { useState, useRef, useMemo, useEffect } from 'react';
import { Track, Playlist } from '../types';
import { evaluateHarmonicMix, CAMELOT_MAP } from '../audio/analyzer';
import { audioEngine } from '../audio/audioEngine';
import { SeratoCrateTree } from './library/SeratoCrateTree';
import { SeratoPreparePane } from './library/SeratoPreparePane';
import { SeratoHistoryPane, HistoryItem } from './library/SeratoHistoryPane';
import { SeratoWaveformPreview } from './library/SeratoWaveformPreview';
import { CamelotKeyBadge } from './library/CamelotKeyBadge';
import { CoverFlowCarousel } from './library/CoverFlowCarousel';
import { SamplerPadSection } from './SamplerPadSection';
import { AutomixToolbarControl, MiniAutomixState, MiniTransitionMode } from './AutomixToolbarControl';
import { 
  Search, 
  Upload, 
  FolderOpen, 
  Cloud, 
  Download, 
  Sparkles, 
  Disc3, 
  Clock, 
  Layers, 
  Check, 
  Folder, 
  Music, 
  Headphones, 
  Volume2, 
  Square, 
  Star, 
  ChevronUp, 
  ChevronDown, 
  Activity, 
  HardDrive, 
  CheckCircle2, 
  X,
  Filter,
  SlidersHorizontal,
  Radio
} from 'lucide-react';

export interface LibraryManagerProps {
  tracks: Track[];
  playlists: Playlist[];
  activePlaylistId: string;
  onSelectPlaylist: (id: string) => void;
  onCreatePlaylist: (name: string, isSmart?: boolean) => void;
  onDeletePlaylist: (id: string) => void;
  onLoadTrackToDeck: (deckId: 'A' | 'B', track: Track) => void;
  onAddTracksFromFiles: (files: FileList | File[]) => Promise<void>;
  deckACamelotKey: string;
  deckBCamelotKey: string;
  deckATrackId?: string;
  deckBTrackId?: string;
  deckABpm?: number;
  deckBBpm?: number;
  onCloudSync: () => void;
  lastCloudSync: string | null;
  onExportLibrary: () => void;
  onImportLibrary: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUpdateTrack?: (updatedTrack: Track) => void;
  automixState?: MiniAutomixState;
  onMiniPause?: () => void;
  onMiniResume?: () => void;
  onMiniSkip?: () => void;
  onMiniTransitionModeChange?: (mode: MiniTransitionMode) => void;
  showAutomixControl?: boolean;
  onToggleAutomixControl?: () => void;
}

type SortField = 'index' | 'title' | 'artist' | 'bpm' | 'key' | 'duration' | 'rating' | 'genre' | 'year';
type SortDirection = 'asc' | 'desc';
type SearchScope = 'all' | 'title' | 'artist' | 'bpm' | 'key' | 'genre' | 'comment';

const SERATO_COLORS = [
  { name: 'Cyan', color: '#06b6d4' },
  { name: 'Amber', color: '#f59e0b' },
  { name: 'Violet', color: '#8b5cf6' },
  { name: 'Emerald', color: '#10b981' },
  { name: 'Rose', color: '#f43f5e' },
  { name: 'Sky', color: '#38bdf8' },
  { name: 'None', color: 'transparent' },
];

export const LibraryManager: React.FC<LibraryManagerProps> = ({
  tracks,
  playlists,
  activePlaylistId,
  onSelectPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onLoadTrackToDeck,
  onAddTracksFromFiles,
  deckACamelotKey,
  deckBCamelotKey,
  deckATrackId,
  deckBTrackId,
  deckABpm = 126,
  deckBBpm = 126,
  onCloudSync,
  lastCloudSync,
  onExportLibrary,
  onImportLibrary,
  onUpdateTrack,
  automixState,
  onMiniPause,
  onMiniResume,
  onMiniSkip,
  onMiniTransitionModeChange,
  showAutomixControl,
  onToggleAutomixControl,
}) => {
  // Navigation View: 'crates' (default table), 'prepare', 'history', 'files'
  const [activeView, setActiveView] = useState<'crates' | 'prepare' | 'history' | 'files'>('crates');

  // Search & Filtering
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [bpmMatchFilter, setBpmMatchFilter] = useState<'all' | 'deckA_4' | 'deckA_8' | 'deckB_8'>('all');
  const [keyMatchFilter, setKeyMatchFilter] = useState<'all' | 'deckA' | 'deckB'>('all');

  // Sorting
  const [sortField, setSortField] = useState<SortField>('index');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // Font size scaler (Serato A- / A+)
  const [fontSizeMode, setFontSizeMode] = useState<'sm' | 'md' | 'lg'>('md');

  // CoverFlow & Sampler Panels visibility (VirtualDJ Layout)
  const [showCoverFlow, setShowCoverFlow] = useState<boolean>(true);
  const [showSampler, setShowSampler] = useState<boolean>(true);
  const [showAutomixInternal, setShowAutomixInternal] = useState<boolean>(false);
  const isAutomixVisible = showAutomixControl !== undefined ? showAutomixControl : showAutomixInternal;

  // Selected track & color picker
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [colorPickerTrackId, setColorPickerTrackId] = useState<string | null>(null);

  // Audition / Headphone Preview
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [previewOffset, setPreviewOffset] = useState<number>(0);

  // Staged Prepare tracks
  const [prepareTracks, setPrepareTracks] = useState<Track[]>([]);

  // Session History
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [playedTrackIds, setPlayedTrackIds] = useState<Set<string>>(new Set());

  // Analyze Files feature (iconic Serato DJ feature)
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [analyzedCount, setAnalyzedCount] = useState(0);

  // UI status
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSuccessMsg, setSyncSuccessMsg] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);

  // File input refs
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);

  // Initialize played tracks with current deck tracks
  useEffect(() => {
    if (deckATrackId) {
      setPlayedTrackIds((prev) => new Set(prev).add(deckATrackId));
    }
    if (deckBTrackId) {
      setPlayedTrackIds((prev) => new Set(prev).add(deckBTrackId));
    }
  }, [deckATrackId, deckBTrackId]);

  // Active playlist resolution
  const currentPlaylist = playlists.find((p) => p.id === activePlaylistId);
  const currentTracks = useMemo(() => {
    if (!currentPlaylist || currentPlaylist.id === 'pl-all') {
      return tracks;
    }
    return currentPlaylist.tracks;
  }, [currentPlaylist, tracks]);

  // Filtered & Sorted Tracks
  const filteredAndSortedTracks = useMemo(() => {
    let result = [...currentTracks];

    // 1. Text Search Filter with Scope
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((track) => {
        switch (searchScope) {
          case 'title':
            return track.title.toLowerCase().includes(q);
          case 'artist':
            return track.artist.toLowerCase().includes(q);
          case 'bpm':
            return track.bpm.toString().includes(q);
          case 'key':
            return (
              track.key.toLowerCase().includes(q) ||
              track.camelotKey.toLowerCase().includes(q)
            );
          case 'genre':
            return track.genre.toLowerCase().includes(q);
          case 'comment':
            return (track.comment || '').toLowerCase().includes(q);
          case 'all':
          default:
            return (
              track.title.toLowerCase().includes(q) ||
              track.artist.toLowerCase().includes(q) ||
              track.genre.toLowerCase().includes(q) ||
              track.key.toLowerCase().includes(q) ||
              track.camelotKey.toLowerCase().includes(q) ||
              track.bpm.toString().includes(q) ||
              (track.album || '').toLowerCase().includes(q) ||
              (track.comment || '').toLowerCase().includes(q)
            );
        }
      });
    }

    // 2. BPM Match Filter (Deck A or B relative)
    if (bpmMatchFilter === 'deckA_4') {
      result = result.filter((t) => Math.abs(t.bpm - deckABpm) / deckABpm <= 0.04);
    } else if (bpmMatchFilter === 'deckA_8') {
      result = result.filter((t) => Math.abs(t.bpm - deckABpm) / deckABpm <= 0.08);
    } else if (bpmMatchFilter === 'deckB_8') {
      result = result.filter((t) => Math.abs(t.bpm - deckBBpm) / deckBBpm <= 0.08);
    }

    // 3. Key Match Filter (Harmonic evaluation)
    if (keyMatchFilter === 'deckA' && deckACamelotKey) {
      result = result.filter((t) => {
        const evalRes = evaluateHarmonicMix(deckACamelotKey, t.camelotKey);
        return evalRes.status !== 'CLASH';
      });
    } else if (keyMatchFilter === 'deckB' && deckBCamelotKey) {
      result = result.filter((t) => {
        const evalRes = evaluateHarmonicMix(deckBCamelotKey, t.camelotKey);
        return evalRes.status !== 'CLASH';
      });
    }

    // 4. Sorting
    result.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'title':
          comparison = a.title.localeCompare(b.title);
          break;
        case 'artist':
          comparison = a.artist.localeCompare(b.artist);
          break;
        case 'bpm':
          comparison = a.bpm - b.bpm;
          break;
        case 'key':
          comparison = a.camelotKey.localeCompare(b.camelotKey);
          break;
        case 'duration':
          comparison = a.duration - b.duration;
          break;
        case 'rating':
          comparison = (a.rating || 0) - (b.rating || 0);
          break;
        case 'genre':
          comparison = a.genre.localeCompare(b.genre);
          break;
        case 'year':
          comparison = (a.year || 0) - (b.year || 0);
          break;
        case 'index':
        default:
          comparison = 0;
          break;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });

    return result;
  }, [
    currentTracks,
    searchQuery,
    searchScope,
    bpmMatchFilter,
    keyMatchFilter,
    deckABpm,
    deckBBpm,
    deckACamelotKey,
    deckBCamelotKey,
    sortField,
    sortDirection,
  ]);

  // Handle column header click for sorting
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // Drag & Drop of audio files from local desktop drive
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(true);
  };

  const handleDragLeave = () => {
    setIsDraggingOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setIsLoadingFiles(true);
      await onAddTracksFromFiles(e.dataTransfer.files);
      setIsLoadingFiles(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setIsLoadingFiles(true);
      await onAddTracksFromFiles(e.target.files);
      setIsLoadingFiles(false);
    }
  };

  // Cloud Sync
  const handleTriggerSync = () => {
    setIsSyncing(true);
    onCloudSync();
    setTimeout(() => {
      setIsSyncing(false);
      setSyncSuccessMsg(true);
      setTimeout(() => setSyncSuccessMsg(false), 3000);
    }, 1200);
  };

  // Serato Analyze Files Action
  const handleAnalyzeFiles = () => {
    if (isAnalyzing || tracks.length === 0) return;
    setIsAnalyzing(true);
    setAnalyzeProgress(0);
    setAnalyzedCount(0);

    const total = tracks.length;
    let current = 0;

    const interval = setInterval(() => {
      current++;
      setAnalyzedCount(current);
      setAnalyzeProgress(Math.round((current / total) * 100));

      if (current >= total) {
        clearInterval(interval);
        setTimeout(() => {
          setIsAnalyzing(false);
        }, 600);
      }
    }, 280);
  };

  // Quick Audition / Pre-listen
  const handleToggleAudition = (track: Track, offset = 0) => {
    if (previewTrackId === track.id) {
      audioEngine.stopPreviewTrack();
      setPreviewTrackId(null);
    } else {
      audioEngine.playPreviewTrack(track, offset * track.duration);
      setPreviewTrackId(track.id);
      setPreviewOffset(offset);
    }
  };

  // Add to Serato Prepare
  const handleAddToPrepare = (track: Track) => {
    if (!prepareTracks.some((t) => t.id === track.id)) {
      setPrepareTracks((prev) => [...prev, track]);
    }
  };

  const handleRemoveFromPrepare = (trackId: string) => {
    setPrepareTracks((prev) => prev.filter((t) => t.id !== trackId));
  };

  const handleClearPrepare = () => {
    setPrepareTracks([]);
  };

  // Load track to Deck with history logging
  const handleLoadTrack = (deckId: 'A' | 'B', track: Track) => {
    audioEngine.stopPreviewTrack();
    setPreviewTrackId(null);

    // Add to session history
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setHistoryItems((prev) => [{ track, deck: deckId, timestamp: timeStr }, ...prev]);
    setPlayedTrackIds((prev) => new Set(prev).add(track.id));

    onLoadTrackToDeck(deckId, track);
  };

  // Rate track (1 to 5 stars)
  const handleRateTrack = (track: Track, rating: number) => {
    const updated = { ...track, rating: track.rating === rating ? 0 : rating };
    if (onUpdateTrack) {
      onUpdateTrack(updated);
    }
  };

  // Set track color tag
  const handleSetTrackColor = (track: Track, color: string) => {
    const updated = { ...track, colorTag: color === 'transparent' ? undefined : color };
    if (onUpdateTrack) {
      onUpdateTrack(updated);
    }
    setColorPickerTrackId(null);
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // Total playing time in crate
  const totalDurationSecs = filteredAndSortedTracks.reduce((acc, t) => acc + t.duration, 0);
  const totalHours = Math.floor(totalDurationSecs / 3600);
  const totalMins = Math.floor((totalDurationSecs % 3600) / 60);

  // Selected track details for status bar
  const selectedTrack = tracks.find((t) => t.id === selectedTrackId) || filteredAndSortedTracks[0];

  return (
    <div
      id="library-manager"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`flex-1 min-h-[420px] bg-[#0a0c10] border ${
        isDraggingOver ? 'border-cyan-400 bg-cyan-950/20' : 'border-slate-800'
      } rounded-lg p-2.5 flex flex-col gap-2 overflow-hidden transition-colors font-mono select-none`}
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.wav,.flac,.aac,.ogg,.m4a"
        className="hidden"
        onChange={handleFileInputChange}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFileInputChange}
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />
      <input
        ref={jsonImportRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={onImportLibrary}
      />

      {/* ========================================================================= */}
      {/* 1. SERATO DJ TOP TOOLBAR & UTILITIES STRIP                               */}
      {/* ========================================================================= */}
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2 border-b border-slate-800/90 pb-2">
        {/* Left: View Tabs + Hard Drive Indicator */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* View Mode Toggle Buttons (Serato Style) */}
          <div className="flex items-center bg-slate-900/90 p-0.5 rounded border border-slate-800">
            <button
              onClick={() => setActiveView('crates')}
              className={`px-2.5 py-1 rounded text-xs font-bold transition-colors ${
                activeView === 'crates'
                  ? 'bg-cyan-600 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              CRATES
            </button>
            <button
              onClick={() => setActiveView('prepare')}
              className={`px-2.5 py-1 rounded text-xs font-bold transition-colors flex items-center gap-1 ${
                activeView === 'prepare'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>PREPARE</span>
              {prepareTracks.length > 0 && (
                <span className="px-1 py-0.2 rounded-full text-[9px] bg-slate-950 text-amber-300 font-extrabold">
                  {prepareTracks.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveView('history')}
              className={`px-2.5 py-1 rounded text-xs font-bold transition-colors flex items-center gap-1 ${
                activeView === 'history'
                  ? 'bg-cyan-600 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>HISTORY</span>
              {historyItems.length > 0 && (
                <span className="px-1 py-0.2 rounded-full text-[9px] bg-slate-950 text-cyan-300 font-extrabold">
                  {historyItems.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveView('files')}
              className={`px-2.5 py-1 rounded text-xs font-bold transition-colors ${
                activeView === 'files'
                  ? 'bg-sky-600 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              FILES
            </button>
          </div>

          {/* Hard Drive Direct Access Pill */}
          <div className="hidden sm:flex items-center gap-1.5 px-2 py-1 bg-[#11141c] border border-slate-800 rounded text-[11px] text-slate-400">
            <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
            <span className="font-bold text-slate-300">C:\Music\DJ_Collection\</span>
            <span className="text-[9px] text-emerald-400 bg-emerald-950/60 px-1 rounded border border-emerald-800/80">
              DIRECT DISK
            </span>
          </div>
        </div>

        {/* Center: Search Field with Scope & Clear */}
        <div className="flex items-center gap-1.5 flex-1 max-w-xl">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              id="library-search-input"
              type="text"
              placeholder={`Search ${searchScope === 'all' ? 'Entire Library' : searchScope.toUpperCase()}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#12151d] border border-slate-700/80 rounded pl-8 pr-7 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Search Scope Filter */}
          <select
            value={searchScope}
            onChange={(e) => setSearchScope(e.target.value as SearchScope)}
            className="bg-[#12151d] border border-slate-700/80 rounded px-2 py-1 text-xs text-slate-300 focus:outline-none focus:border-cyan-400"
            title="Filter search field"
          >
            <option value="all">All Fields</option>
            <option value="title">Song Title</option>
            <option value="artist">Artist</option>
            <option value="bpm">BPM</option>
            <option value="key">Key</option>
            <option value="genre">Genre</option>
            <option value="comment">Comment</option>
          </select>

          {/* BPM Match Filter */}
          <select
            value={bpmMatchFilter}
            onChange={(e) => setBpmMatchFilter(e.target.value as any)}
            className="hidden md:block bg-[#12151d] border border-slate-700/80 rounded px-2 py-1 text-xs text-slate-300 focus:outline-none focus:border-cyan-400"
            title="Filter by tempo range relative to active decks"
          >
            <option value="all">All Tempos</option>
            <option value="deckA_4">Deck 1 (±4% BPM)</option>
            <option value="deckA_8">Deck 1 (±8% BPM)</option>
            <option value="deckB_8">Deck 2 (±8% BPM)</option>
          </select>

          {/* Harmonic Key Filter */}
          <select
            value={keyMatchFilter}
            onChange={(e) => setKeyMatchFilter(e.target.value as any)}
            className="hidden lg:block bg-[#12151d] border border-slate-700/80 rounded px-2 py-1 text-xs text-slate-300 focus:outline-none focus:border-cyan-400"
            title="Harmonic mixing key compatibility filter"
          >
            <option value="all">All Keys</option>
            <option value="deckA">Harmonic Deck 1 ({deckACamelotKey})</option>
            <option value="deckB">Harmonic Deck 2 ({deckBCamelotKey})</option>
          </select>
        </div>

        {/* Right: Analyze Files Button + Serato Font Sizer + Actions */}
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {/* Analyze Files (Iconic Serato DJ Feature) */}
          <button
            id="btn-analyze-files"
            onClick={handleAnalyzeFiles}
            disabled={isAnalyzing}
            className={`px-2.5 py-1 rounded text-xs font-bold flex items-center gap-1.5 border transition-all ${
              isAnalyzing
                ? 'bg-amber-950/80 text-amber-300 border-amber-500'
                : 'bg-slate-900 hover:bg-slate-800 text-amber-400 border-amber-500/40 hover:border-amber-400'
            }`}
            title="Serato DJ Batch Audio Analyzer: Computes BPM, Beatgrid & Harmonic Camelot Key"
          >
            <Activity className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin text-amber-400' : 'text-amber-400'}`} />
            <span>{isAnalyzing ? `Analyzing [${analyzedCount}/${tracks.length}] ${analyzeProgress}%` : 'Analyze Files'}</span>
          </button>

          {/* Serato Font Size Controls (A- / A+) */}
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded p-0.5 text-[11px] text-slate-400">
            <button
              onClick={() => setFontSizeMode('sm')}
              className={`px-1.5 py-0.5 rounded font-bold ${fontSizeMode === 'sm' ? 'bg-slate-800 text-cyan-300' : 'hover:text-white'}`}
              title="Compact font size"
            >
              A-
            </button>
            <button
              onClick={() => setFontSizeMode('md')}
              className={`px-1.5 py-0.5 rounded font-bold ${fontSizeMode === 'md' ? 'bg-slate-800 text-cyan-300' : 'hover:text-white'}`}
              title="Standard font size"
            >
              A
            </button>
            <button
              onClick={() => setFontSizeMode('lg')}
              className={`px-1.5 py-0.5 rounded font-bold ${fontSizeMode === 'lg' ? 'bg-slate-800 text-cyan-300' : 'hover:text-white'}`}
              title="Large font size for live booths"
            >
              A+
            </button>
          </div>

          {/* Import Audio Files */}
          <button
            id="btn-import-audio-files"
            onClick={() => fileInputRef.current?.click()}
            className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded text-xs flex items-center gap-1 transition-colors"
            title="Import audio files from hard drive"
          >
            <Upload className="w-3 h-3 text-cyan-400" />
            <span className="hidden sm:inline">+ Files</span>
          </button>

          {/* Scan Folder */}
          <button
            id="btn-import-folder"
            onClick={() => folderInputRef.current?.click()}
            className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded text-xs flex items-center gap-1 transition-colors"
            title="Scan entire music folder"
          >
            <FolderOpen className="w-3 h-3 text-amber-400" />
            <span className="hidden sm:inline">+ Folder</span>
          </button>

          {/* Cloud Sync */}
          <button
            id="btn-cloud-sync"
            onClick={handleTriggerSync}
            disabled={isSyncing}
            className={`px-2 py-1 rounded text-xs flex items-center gap-1 border transition-all ${
              syncSuccessMsg
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
            }`}
            title="Sync crates & hot cue metadata"
          >
            <Cloud className={`w-3 h-3 ${isSyncing ? 'animate-bounce text-cyan-400' : 'text-sky-400'}`} />
            <span className="hidden md:inline">{isSyncing ? 'Syncing...' : syncSuccessMsg ? 'Synced' : 'Sync'}</span>
          </button>

          {/* CoverFlow 3D Carousel Toggle */}
          <button
            id="btn-toggle-coverflow"
            onClick={() => setShowCoverFlow(!showCoverFlow)}
            className={`px-2 py-1 rounded text-xs flex items-center gap-1 border transition-all ${
              showCoverFlow
                ? 'bg-cyan-950 text-cyan-300 border-cyan-500 font-bold'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border-slate-800'
            }`}
            title="Toggle 3D Album CoverFlow Carousel"
          >
            <Disc3 className={`w-3 h-3 ${showCoverFlow ? 'text-cyan-400 animate-spin' : ''}`} style={{ animationDuration: '6s' }} />
            <span className="hidden sm:inline">CoverFlow</span>
          </button>

          {/* Performance Sampler Toggle */}
          <button
            id="btn-toggle-sampler"
            onClick={() => setShowSampler(!showSampler)}
            className={`px-2 py-1 rounded text-xs flex items-center gap-1 border transition-all ${
              showSampler
                ? 'bg-orange-950 text-orange-300 border-orange-500 font-bold'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border-slate-800'
            }`}
            title="Toggle 8-Pad Performance Sampler"
          >
            <SlidersHorizontal className="w-3 h-3 text-orange-400" />
            <span className="hidden sm:inline">Sampler</span>
          </button>

          {/* Embedded Automix Live Control Toggle */}
          {automixState && onMiniPause && onMiniResume && onMiniSkip && onMiniTransitionModeChange && (
            <button
              id="btn-toggle-automix-live"
              onClick={onToggleAutomixControl || (() => setShowAutomixInternal(!showAutomixInternal))}
              className={`px-2 py-1 rounded text-xs flex items-center gap-1 border transition-all cursor-pointer ${
                isAutomixVisible || automixState.isActive
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-500 font-bold shadow-[0_0_8px_rgba(16,185,129,0.3)]'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border-slate-800'
              }`}
              title="Toggle Embedded Automix Live Control"
            >
              <Radio className={`w-3 h-3 ${automixState.isActive ? 'text-emerald-400 animate-pulse' : 'text-slate-400'}`} />
              <span className="hidden sm:inline">Automix</span>
              {automixState.isActive && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping ml-0.5" />}
            </button>
          )}

          {/* Export JSON backup */}
          <button
            id="btn-export-library"
            onClick={onExportLibrary}
            className="p-1 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 rounded transition-colors"
            title="Backup library configuration to JSON"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* EMBEDDED AUTOMIX LIVE CONTROL ROW (When active or toggled)               */}
      {/* ========================================================================= */}
      {(isAutomixVisible || (automixState && automixState.isActive)) &&
        automixState &&
        onMiniPause &&
        onMiniResume &&
        onMiniSkip &&
        onMiniTransitionModeChange && (
          <div className="shrink-0 mb-1">
            <AutomixToolbarControl
              automixState={automixState}
              onPause={onMiniPause}
              onResume={onMiniResume}
              onSkip={onMiniSkip}
              onTransitionModeChange={onMiniTransitionModeChange}
              isExpanded={isAutomixVisible}
              onToggleExpand={onToggleAutomixControl || (() => setShowAutomixInternal(!showAutomixInternal))}
            />
          </div>
        )}

      {/* ========================================================================= */}
      {/* 2. MAIN WORKSPACE: SERATO CRATE TREE + ACTIVE VIEW PANE                  */}
      {/* ========================================================================= */}
      <div className="flex-1 flex flex-col md:flex-row gap-2 min-h-0 overflow-hidden">
        {/* Left Crate Tree Navigation */}
        <SeratoCrateTree
          playlists={playlists}
          activePlaylistId={activePlaylistId}
          onSelectPlaylist={onSelectPlaylist}
          onCreatePlaylist={onCreatePlaylist}
          onDeletePlaylist={onDeletePlaylist}
          totalTrackCount={tracks.length}
          prepareCount={prepareTracks.length}
          historyCount={historyItems.length}
          activeView={activeView}
          onSelectView={setActiveView}
        />

        {/* Center / Right View */}
        {activeView === 'prepare' ? (
          <SeratoPreparePane
            prepareTracks={prepareTracks}
            onRemoveFromPrepare={handleRemoveFromPrepare}
            onClearPrepare={handleClearPrepare}
            onLoadTrackToDeck={handleLoadTrack}
            deckACamelotKey={deckACamelotKey}
            deckBCamelotKey={deckBCamelotKey}
          />
        ) : activeView === 'history' ? (
          <SeratoHistoryPane
            historyItems={historyItems}
            onLoadTrackToDeck={handleLoadTrack}
            onClearHistory={() => setHistoryItems([])}
          />
        ) : activeView === 'files' ? (
          /* Hard Drive File Explorer View */
          <div className="flex-1 flex flex-col bg-[#0b0e14] rounded-md border border-slate-800/80 p-4 font-mono text-xs overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <HardDrive className="w-5 h-5 text-sky-400" />
                <span className="font-bold text-slate-200 text-sm">HARD DRIVE AUDIO DIRECTORIES</span>
              </div>
              <button
                onClick={() => folderInputRef.current?.click()}
                className="px-3 py-1 bg-sky-600 hover:bg-sky-500 text-slate-950 font-bold rounded flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Select Folder from Drive</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
              {[
                { name: 'C:\\Music\\DJ_Collection\\', count: tracks.length, desc: 'Primary audio library' },
                { name: 'C:\\Users\\DJ\\Downloads\\Trax\\', count: 14, desc: 'Recent downloads & pool' },
                { name: 'D:\\Live_Gigs\\2026_PeakTime\\', count: 28, desc: 'External USB drive' },
              ].map((dir, idx) => (
                <div
                  key={idx}
                  onClick={() => fileInputRef.current?.click()}
                  className="p-3 bg-slate-900/80 hover:bg-slate-800/80 border border-slate-800 hover:border-cyan-500/50 rounded cursor-pointer transition-all group"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Folder className="w-4 h-4 text-amber-400 group-hover:text-cyan-400" />
                    <span className="font-bold text-slate-200 truncate">{dir.name}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{dir.desc}</span>
                    <span className="text-cyan-400 font-bold">{dir.count} items</span>
                  </div>
                </div>
              ))}
            </div>

            <div
              onClick={() => fileInputRef.current?.click()}
              className="p-8 border-2 border-dashed border-slate-700 hover:border-cyan-400 rounded-lg flex flex-col items-center justify-center text-center cursor-pointer transition-colors bg-slate-950/40"
            >
              <Upload className="w-8 h-8 text-cyan-400 mb-2" />
              <span className="text-sm font-bold text-slate-200 mb-1">
                Drop Audio Files Here or Click to Browse Hard Drive
              </span>
              <span className="text-slate-500 text-[11px] max-w-md">
                Reads MP3, WAV, FLAC, AAC, OGG, and M4A. Audio buffers are decoded instantly and analyzed for exact BPM, Beatgrids, and Camelot Harmonic Key tags.
              </span>
            </div>
          </div>
        ) : (
          /* Main Serato DJ Table Grid with optional 3D CoverFlow Carousel */
          <div className="flex-1 bg-[#0b0e14] rounded-md border border-slate-800/80 flex flex-col overflow-hidden min-w-0">
            {/* 3D CoverFlow Album Artwork Carousel */}
            {showCoverFlow && (
              <CoverFlowCarousel
                tracks={filteredAndSortedTracks}
                selectedTrackId={selectedTrackId}
                onSelectTrack={(track) => setSelectedTrackId(track.id)}
                onLoadTrackToDeck={handleLoadTrack}
              />
            )}

            {/* Serato Table Column Headers */}
            <div className="grid grid-cols-12 gap-1 px-3 py-1.5 bg-[#12151e] border-b border-slate-800 text-[10px] text-slate-400 font-bold uppercase tracking-wider select-none shrink-0">
              {/* # Index / Played / Color */}
              <div className="col-span-1 flex items-center gap-1.5">
                <button
                  onClick={() => handleSort('index')}
                  className="hover:text-cyan-300 flex items-center gap-0.5"
                >
                  <span>#</span>
                  {sortField === 'index' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Song Title */}
              <div className="col-span-3 flex items-center">
                <button
                  onClick={() => handleSort('title')}
                  className="hover:text-cyan-300 flex items-center gap-0.5"
                >
                  <span>SONG</span>
                  {sortField === 'title' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Artist */}
              <div className="col-span-2 flex items-center">
                <button
                  onClick={() => handleSort('artist')}
                  className="hover:text-cyan-300 flex items-center gap-0.5"
                >
                  <span>ARTIST</span>
                  {sortField === 'artist' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* BPM */}
              <div className="col-span-1 text-center flex items-center justify-center">
                <button
                  onClick={() => handleSort('bpm')}
                  className="hover:text-cyan-300 flex items-center gap-0.5"
                >
                  <span>BPM</span>
                  {sortField === 'bpm' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Key / Camelot */}
              <div className="col-span-1 text-center flex items-center justify-center">
                <button
                  onClick={() => handleSort('key')}
                  className="hover:text-cyan-300 flex items-center gap-0.5"
                >
                  <span>KEY</span>
                  {sortField === 'key' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Duration Time */}
              <div className="col-span-1 text-center flex items-center justify-center">
                <button
                  onClick={() => handleSort('duration')}
                  className="hover:text-cyan-300 flex items-center gap-0.5"
                >
                  <span>TIME</span>
                  {sortField === 'duration' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Serato Overview Waveform */}
              <div className="col-span-2 text-center flex items-center justify-center">
                <span>OVERVIEW WAVEFORM</span>
              </div>

              {/* Load Decks / Prep */}
              <div className="col-span-1 text-right">
                <span>LOAD</span>
              </div>
            </div>

            {/* Table Rows Body */}
            <div
              className={`flex-1 overflow-y-auto divide-y divide-slate-800/40 ${
                fontSizeMode === 'sm'
                  ? 'text-[11px]'
                  : fontSizeMode === 'lg'
                  ? 'text-[13px]'
                  : 'text-xs'
              }`}
            >
              {isLoadingFiles ? (
                <div className="p-10 flex flex-col items-center justify-center gap-2 text-cyan-400">
                  <Disc3 className="w-7 h-7 animate-spin" />
                  <span className="font-bold">Decoding Audio & Analyzing Beatgrids...</span>
                </div>
              ) : filteredAndSortedTracks.length === 0 ? (
                <div className="p-10 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
                  <Music className="w-7 h-7 text-slate-600" />
                  <span className="font-semibold text-slate-400">No tracks found</span>
                  <span className="text-[11px] text-slate-600">
                    Try adjusting search filters or drag & drop audio files directly into this window.
                  </span>
                </div>
              ) : (
                filteredAndSortedTracks.map((track, idx) => {
                  const isLoadedOnDeckA = deckATrackId === track.id;
                  const isLoadedOnDeckB = deckBTrackId === track.id;
                  const isPlayed = playedTrackIds.has(track.id);
                  const isSelected = selectedTrackId === track.id;
                  const isAuditioning = previewTrackId === track.id;

                  // Evaluate harmonic compatibility with active deck
                  const harmonicMatchA = evaluateHarmonicMix(deckACamelotKey, track.camelotKey);

                  // Serato row striping
                  const rowBg = isLoadedOnDeckA
                    ? 'bg-cyan-950/40 border-l-2 border-l-cyan-400'
                    : isLoadedOnDeckB
                    ? 'bg-orange-950/40 border-l-2 border-l-orange-400'
                    : isSelected
                    ? 'bg-slate-800/80 border-l-2 border-l-slate-400'
                    : idx % 2 === 0
                    ? 'bg-[#0d1017]'
                    : 'bg-[#0b0e14]';

                  return (
                    <div
                      key={track.id}
                      onClick={() => setSelectedTrackId(track.id)}
                      className={`grid grid-cols-12 gap-1 px-3 py-1.5 items-center transition-colors group relative cursor-pointer hover:bg-slate-800/70 ${rowBg}`}
                    >
                      {/* # Index / Played circle / Color Tag */}
                      <div className="col-span-1 flex items-center gap-1.5">
                        <span className="w-4 text-[10px] text-slate-500 font-bold">
                          {idx + 1}
                        </span>

                        {/* Serato Played State Indicator */}
                        <div
                          className={`w-2.5 h-2.5 rounded-full border shrink-0 transition-colors ${
                            isPlayed
                              ? 'bg-cyan-500 border-cyan-300 shadow-[0_0_6px_rgba(6,182,212,0.6)]'
                              : 'bg-transparent border-slate-700'
                          }`}
                          title={isPlayed ? 'Played in current session' : 'Unplayed'}
                        />

                        {/* Serato Track Color Tag Picker */}
                        <div className="relative">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setColorPickerTrackId(colorPickerTrackId === track.id ? null : track.id);
                            }}
                            className="w-2.5 h-2.5 rounded-sm shrink-0 border border-slate-700 hover:scale-125 transition-transform"
                            style={{
                              backgroundColor: track.colorTag || track.accentColor || '#38bdf8',
                            }}
                            title="Click to assign Serato color tag"
                          />

                          {/* Color Dropdown */}
                          {colorPickerTrackId === track.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute left-0 top-5 z-30 bg-[#161a24] border border-slate-700 rounded shadow-xl p-1.5 flex items-center gap-1.5"
                            >
                              {SERATO_COLORS.map((c) => (
                                <button
                                  key={c.name}
                                  onClick={() => handleSetTrackColor(track, c.color)}
                                  className="w-3.5 h-3.5 rounded-sm border border-slate-700 hover:scale-125 transition-transform"
                                  style={{ backgroundColor: c.color }}
                                  title={c.name}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Song Title + Deck Status Badges */}
                      <div className="col-span-3 flex items-center gap-1.5 truncate">
                        {/* Quick Audition Cue Button on Hover */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleAudition(track);
                          }}
                          className={`p-1 rounded transition-colors shrink-0 ${
                            isAuditioning
                              ? 'bg-cyan-500 text-slate-950 font-bold'
                              : 'text-slate-500 hover:text-cyan-300 hover:bg-slate-700 opacity-0 group-hover:opacity-100'
                          }`}
                          title={isAuditioning ? 'Stop Audition' : 'Cue Audition Track'}
                        >
                          <Headphones className="w-3 h-3" />
                        </button>

                        <div className="flex flex-col truncate">
                          <div className="flex items-center gap-1.5 truncate">
                            <span
                              className={`font-extrabold truncate ${
                                isSelected || isLoadedOnDeckA || isLoadedOnDeckB
                                  ? 'text-white'
                                  : 'text-slate-200 group-hover:text-white'
                              }`}
                            >
                              {track.title}
                            </span>

                            {isLoadedOnDeckA && (
                              <span className="px-1 py-0.2 rounded text-[9px] font-black bg-cyan-500 text-slate-950">
                                DECK 1
                              </span>
                            )}
                            {isLoadedOnDeckB && (
                              <span className="px-1 py-0.2 rounded text-[9px] font-black bg-orange-500 text-slate-950">
                                DECK 2
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500 truncate">
                            {track.genre} {track.year ? `• ${track.year}` : ''}
                          </span>
                        </div>
                      </div>

                      {/* Artist */}
                      <div className="col-span-2 text-slate-400 group-hover:text-slate-200 truncate font-semibold">
                        {track.artist}
                      </div>

                      {/* BPM (Highlighted if matching Deck A) */}
                      <div className="col-span-1 text-center">
                        <span
                          className={`font-bold font-mono px-1 py-0.5 rounded ${
                            Math.abs(track.bpm - deckABpm) <= 0.5
                              ? 'text-emerald-400 bg-emerald-950/60 border border-emerald-800/80'
                              : 'text-slate-200'
                          }`}
                        >
                          {track.bpm.toFixed(1)}
                        </span>
                      </div>

                      {/* Serato Camelot Key Badge */}
                      <div className="col-span-1 text-center flex items-center justify-center">
                        <CamelotKeyBadge
                          camelotKey={track.camelotKey}
                          musicalKey={track.key}
                          deckAKey={deckACamelotKey}
                          deckBKey={deckBCamelotKey}
                          size="sm"
                        />
                      </div>

                      {/* Duration */}
                      <div className="col-span-1 text-center text-slate-400 font-mono text-[11px]">
                        {formatDuration(track.duration)}
                      </div>

                      {/* Overview Waveform (Serato 3-Band Color Waveform) */}
                      <div className="col-span-2 px-1">
                        <SeratoWaveformPreview
                          waveformData={track.waveformData}
                          accentColor={track.accentColor}
                          duration={track.duration}
                          previewOffset={isAuditioning ? previewOffset : 0}
                          isPlayingPreview={isAuditioning}
                          onScrubPreview={(percent) => handleToggleAudition(track, percent)}
                        />
                      </div>

                      {/* Load Deck A / Deck B / Prep Actions */}
                      <div className="col-span-1 flex items-center justify-end gap-1">
                        <button
                          id={`btn-load-a-${track.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleLoadTrack('A', track);
                          }}
                          className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-cyan-500 hover:text-slate-950 text-cyan-400 border border-cyan-700 text-[9px] font-extrabold transition-colors"
                          title={`Load "${track.title}" to Deck 1`}
                        >
                          1
                        </button>
                        <button
                          id={`btn-load-b-${track.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleLoadTrack('B', track);
                          }}
                          className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-orange-500 hover:text-slate-950 text-orange-400 border border-orange-700 text-[9px] font-extrabold transition-colors"
                          title={`Load "${track.title}" to Deck 2`}
                        >
                          2
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddToPrepare(track);
                          }}
                          className="p-1 rounded text-slate-500 hover:text-amber-400 hover:bg-slate-800 transition-colors"
                          title="Stage in Serato Prepare crate"
                        >
                          <Layers className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Right: 8-Pad Performance Sampler & Automix Hub */}
        {showSampler && (
          <SamplerPadSection availableTracks={tracks} />
        )}
      </div>

      {/* ========================================================================= */}
      {/* 3. SERATO DJ BOTTOM STATUS BAR                                           */}
      {/* ========================================================================= */}
      <div className="flex items-center justify-between px-2 py-1 bg-[#090b10] border-t border-slate-800 text-[10px] text-slate-400 font-mono">
        {/* Left: Total Tracks & Time */}
        <div className="flex items-center gap-3">
          <span className="font-bold text-slate-300">
            {filteredAndSortedTracks.length} TRACKS
          </span>
          <span className="text-slate-500">•</span>
          <span>
            {totalHours > 0 ? `${totalHours}h ` : ''}
            {totalMins}m PLAY TIME
          </span>
          {previewTrackId && (
            <>
              <span className="text-slate-500">•</span>
              <div className="flex items-center gap-1 text-cyan-400">
                <Volume2 className="w-3 h-3 animate-pulse" />
                <span>Auditioning Preview...</span>
                <button
                  onClick={() => {
                    audioEngine.stopPreviewTrack();
                    setPreviewTrackId(null);
                  }}
                  className="ml-1 text-rose-400 hover:underline"
                >
                  [Stop]
                </button>
              </div>
            </>
          )}
        </div>

        {/* Center: Selected track info */}
        {selectedTrack && (
          <div className="hidden lg:flex items-center gap-2 text-slate-300 truncate max-w-md">
            <span className="font-bold truncate text-white">{selectedTrack.title}</span>
            <span className="text-slate-500">-</span>
            <span className="text-slate-400 truncate">{selectedTrack.artist}</span>
            <span className="text-cyan-400 font-bold">{selectedTrack.bpm.toFixed(1)} BPM</span>
            <span className="text-slate-500">[{selectedTrack.camelotKey}]</span>
          </div>
        )}

        {/* Right: Engine Status */}
        <div className="flex items-center gap-2">
          <span className="text-slate-500 hidden sm:inline">SERATO AUDIO CORE 64-BIT</span>
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span className="text-emerald-400 font-bold">READY</span>
        </div>
      </div>
    </div>
  );
};
