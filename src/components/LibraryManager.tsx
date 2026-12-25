import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { TrackEditor } from './TrackEditor';
import { Track, Playlist } from '../types';
import { evaluateHarmonicMix } from '../audio/analyzer';
import { audioEngine } from '../audio/audioEngine';
import { ImportItem, TRACK_DRAG_TYPE, itemsFromDrop } from '../utils/importFiles';
import { shortcutBlocked } from '../utils/shortcuts';
import { CrateTree, isFolder, LibraryView } from './library/CrateTree';
import { DjFxManager } from './library/DjFxManager';
import { SpotifyPane } from './library/SpotifyPane';
import type { FxDeck } from '../utils/djfx';
import { prepareStems, STEMS_CRATE, useStems } from '../utils/stems';
import { SmartCrateModal } from './library/SmartCrateModal';
import { SeratoPreparePane } from './library/SeratoPreparePane';
import { SeratoHistoryPane, HistoryItem } from './library/SeratoHistoryPane';
import { SeratoWaveformPreview } from './library/SeratoWaveformPreview';
import { CamelotKeyBadge } from './library/CamelotKeyBadge';
import { CoverFlowCarousel } from './library/CoverFlowCarousel';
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
  Star, 
  ChevronUp, 
  ChevronDown, 
  Activity, 
  HardDrive, 
  X,
  SlidersHorizontal,
  Radio,
  Zap,
  Maximize2,
  Minimize2,
  Play,
  Shuffle,
  Trash2,
  Info,
  ListMusic,
  History,
  CheckCircle2
} from 'lucide-react';

export interface LibraryManagerProps {
  tracks: Track[];
  playlists: Playlist[];
  activePlaylistId: string;
  onSelectPlaylist: (id: string) => void;
  onCreatePlaylist: (name: string, smartCriteria?: Playlist['smartCriteria'], options?: { folder?: boolean; parentId?: string; tracks?: Track[] }) => string;
  onRenamePlaylist: (id: string, name: string) => void;
  onMovePlaylist: (id: string, parentId?: string) => void;
  onShiftPlaylist: (id: string, delta: 1 | -1) => void;
  onAddToCrate: (crateId: string, songs: Track[]) => void;
  onRemoveFromCrate: (crateId: string, trackIds: string[]) => void;
  onRemoveTracks: (songs: Track[]) => void;
  onDeletePlaylist: (id: string) => void;
  onLoadTrackToDeck: (deckId: 'A' | 'B' | 'C' | 'D', track: Track) => void;
  onAddTracksFromFiles: (files: FileList | File[] | ImportItem[]) => Promise<unknown>;
  onDropOnCrate?: (playlistId: string, trackId: string) => void;
  droppedLoad?: { deckId: 'A' | 'B' | 'C' | 'D'; track: Track; n: number } | null;
  deckACamelotKey: string;
  deckBCamelotKey: string;
  deckATrackId?: string;
  deckBTrackId?: string;
  deckABpm?: number;
  deckBBpm?: number;
  onAnalyzeLibrary: (onProgress: (done: number, total: number) => void) => Promise<void>;
  onExportLibrary: () => void;
  onImportLibrary: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onReanalyzeTrack?: (track: Track) => Promise<void>;
  onUpdateTrack?: (updatedTrack: Track) => void;
  onRemoveTrack?: (track: Track) => void;
  automixState?: MiniAutomixState;
  onMiniPause?: () => void;
  onMiniResume?: () => void;
  onMiniSkip?: () => void;
  onMiniStop?: () => void;
  onMiniTransitionModeChange?: (mode: MiniTransitionMode) => void;
  showAutomixControl?: boolean;
  onToggleAutomixControl?: () => void;
  isFourDeck?: boolean;
  // Automix Queue & Integration Props
  automixQueue?: Track[];
  onEnqueueAutomix?: (track: Track) => void;
  onEnqueueNextAutomix?: (track: Track) => void;
  onRemoveFromAutomixQueue?: (trackId: string) => void;
  onReorderAutomixQueue?: (newQueue: Track[]) => void;
  onClearAutomixQueue?: () => void;
  onShuffleAutomixQueue?: () => void;
  onStartAutomix?: () => void;
  activePlayingTrack?: Track | null;
  // Maximize / Compact view
  isLibraryMaximized?: boolean;
  openQueue?: boolean;
  onToggleLibraryMaximize?: () => void;
  className?: string;
}

type PlayedSong = { id: string; deck: 'A' | 'B' | 'C' | 'D'; timestamp: string };

function readList<T>(key: string): T[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

type SortField = 'index' | 'title' | 'artist' | 'bpm' | 'key' | 'duration' | 'rating' | 'genre' | 'year';
type SortDirection = 'asc' | 'desc';
type SearchScope = 'all' | 'title' | 'artist' | 'bpm' | 'key' | 'genre' | 'comment';
type UtilityPanelType = 'none' | 'queue' | 'prepare' | 'history' | 'coverflow' | 'detail';

const SERATO_COLORS = [
  { name: 'Cyan', color: '#06b6d4' },
  { name: 'Amber', color: '#f59e0b' },
  { name: 'Violet', color: '#8b5cf6' },
  { name: 'Emerald', color: '#10b981' },
  { name: 'Rose', color: '#f43f5e' },
  { name: 'Sky', color: '#38bdf8' },
  { name: 'None', color: 'transparent' },
];

const BPM_RANGES: Array<[string, string, number, number]> = [
  ['all', 'All', 0, 1e9],
  ['r1', 'Under 100', 0, 100],
  ['r2', '100-114', 100, 115],
  ['r3', '115-124', 115, 125],
  ['r4', '125-134', 125, 135],
  ['r5', '135 and up', 135, 1e9],
];
const CAMELOT_KEYS = Array.from({ length: 12 }, (_, i) => [`${i + 1}A`, `${i + 1}B`]).flat();
const SORTS: Array<[SortField, SortDirection, string]> = [
  ['index', 'asc', 'Added'],
  ['bpm', 'asc', 'BPM low to high'],
  ['bpm', 'desc', 'BPM high to low'],
  ['key', 'asc', 'Key'],
  ['title', 'asc', 'Title'],
  ['artist', 'asc', 'Artist'],
];

export const LibraryManager: React.FC<LibraryManagerProps> = ({
  tracks,
  playlists,
  activePlaylistId,
  onSelectPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onRenamePlaylist,
  onMovePlaylist,
  onShiftPlaylist,
  onAddToCrate,
  onRemoveFromCrate,
  onRemoveTracks,
  onLoadTrackToDeck,
  onAddTracksFromFiles,
  deckACamelotKey,
  deckBCamelotKey,
  deckATrackId,
  deckBTrackId,
  deckABpm = 126,
  deckBBpm = 126,
  onAnalyzeLibrary,
  onExportLibrary,
  onImportLibrary,
  onUpdateTrack,
  onReanalyzeTrack,
  automixState,
  onMiniPause,
  onMiniResume,
  onMiniSkip,
  onMiniStop,
  onMiniTransitionModeChange,
  onRemoveTrack,
  onDropOnCrate,
  droppedLoad,
  showAutomixControl,
  onToggleAutomixControl,
  isFourDeck = false,
  automixQueue = [],
  onEnqueueAutomix,
  onEnqueueNextAutomix,
  onRemoveFromAutomixQueue,
  onReorderAutomixQueue,
  onClearAutomixQueue,
  onShuffleAutomixQueue,
  onStartAutomix,
  activePlayingTrack,
  isLibraryMaximized = false,
  openQueue = false,
  onToggleLibraryMaximize,
  className: customClassName,
}) => {
  // Navigation View: 'crates' (default table), 'prepare', 'history', 'files'
  const [activeView, setActiveView] = useState<LibraryView>('crates');
  const [djDeck, setDjDeck] = useState<FxDeck>('A');
  // Songs ticked in the list, and the crate that new files go into
  const [picked, setPicked] = useState<string[]>([]);
  const lastPicked = useRef<string | null>(null);
  const stems = useStems();
  const crateInputRef = useRef<HTMLInputElement | null>(null);
  const importCrate = useRef('');

  // Left Crate Tree Toggle
  const [isCratesVisible, setIsCratesVisible] = useState<boolean>(true);

  // Crates sidebar width: drag the handle, or double-click it to reset
  const [cratesWidth, setCratesWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('lazzydj.cratesWidth'));
    return saved >= 180 && saved <= 480 && saved !== 208 ? saved : 244;
  });
  const resizeCrates = (width: number) => {
    const next = Math.round(Math.max(180, Math.min(480, width)));
    setCratesWidth(next);
    localStorage.setItem('lazzydj.cratesWidth', String(next));
  };
  const startCratesResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = cratesWidth;
    const move = (ev: PointerEvent) => resizeCrates(startWidth + ev.clientX - startX);
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // Right Utility Panel: Single-panel active state (collapsible)
  const [activeUtilityPanel, setActiveUtilityPanel] = useState<UtilityPanelType>('none');

  // Search & Filtering
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [bpmMatchFilter, setBpmMatchFilter] = useState<'all' | 'deckA_4' | 'deckA_8' | 'deckB_8'>('all');
  const [keyMatchFilter, setKeyMatchFilter] = useState<'all' | 'deckA' | 'deckB'>('all');

  // Sorting
  const [sortField, setSortField] = useState<SortField>('index');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // Filter by bar
  const [showFilters, setShowFilters] = useState(() => localStorage.getItem('lazzydj.filterBar') !== '0');
  const [bpmRange, setBpmRange] = useState('all');
  const [keyPick, setKeyPick] = useState('all');
  const toggleFilters = () => {
    // A hidden filter must not keep hiding songs
    if (showFilters) { setBpmRange('all'); setKeyPick('all'); }
    localStorage.setItem('lazzydj.filterBar', showFilters ? '0' : '1');
    setShowFilters(!showFilters);
  };
  const resetFilters = () => {
    setBpmRange('all');
    setKeyPick('all');
    setSearchQuery('');
    setBpmMatchFilter('all');
    setKeyMatchFilter('all');
    setSortField('index');
    setSortDirection('asc');
  };

  // Font size scaler (Serato A- / A / A+)
  const [fontSizeMode, setFontSizeMode] = useState<'sm' | 'md' | 'lg'>('md');

  // Embedded Automix ribbon visibility
  const [showAutomixInternal, setShowAutomixInternal] = useState<boolean>(false);
  const isAutomixVisible = showAutomixControl !== undefined ? showAutomixControl : showAutomixInternal;

  // Selected track & color picker
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [colorPickerTrackId, setColorPickerTrackId] = useState<string | null>(null);

  // Audition / Headphone Preview
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [previewOffset, setPreviewOffset] = useState<number>(0);

  // Staged Prepare tracks
  const [prepareIds, setPrepareIds] = useState<string[]>(() => readList('lazzydj.prepare'));
  const prepareTracks = useMemo(
    () => prepareIds.map((id) => tracks.find((t) => t.id === id)).filter((t): t is Track => !!t),
    [prepareIds, tracks]
  );

  // Session History
  const [history, setHistory] = useState<PlayedSong[]>(() => readList('lazzydj.history'));
  const historyItems = useMemo(
    () => history.flatMap<HistoryItem>(({ id, deck, timestamp }) => {
      const track = tracks.find((t) => t.id === id);
      return track ? [{ track, deck, timestamp }] : [];
    }),
    [history, tracks]
  );
  useEffect(() => { localStorage.setItem('lazzydj.prepare', JSON.stringify(prepareIds)); }, [prepareIds]);
  useEffect(() => { localStorage.setItem('lazzydj.history', JSON.stringify(history)); }, [history]);
  const logPlayed = (track: Track, deck: PlayedSong['deck']) => {
    const timestamp = new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    setHistory((prev) => [{ id: track.id, deck, timestamp }, ...prev].slice(0, 300));
  };
  const [isSmartOpen, setIsSmartOpen] = useState(false);
  const [playedTrackIds, setPlayedTrackIds] = useState<Set<string>>(new Set());

  // Analyze Files feature
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(0);
  const [analyzedCount, setAnalyzedCount] = useState(0);
  const [analyzeTotal, setAnalyzeTotal] = useState(0);

  // UI status
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [enqueuedFeedbackId, setEnqueuedFeedbackId] = useState<string | null>(null);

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

  const openCrate = activeView === 'crates' && currentPlaylist && currentPlaylist.id !== 'pl-all' ? currentPlaylist : null;
  const editable = openCrate && !isFolder(openCrate) && !openCrate.smartCriteria ? openCrate : null;
  const targetCrates = playlists.filter((p) => p.id !== 'pl-all' && !isFolder(p) && !p.smartCriteria && p.id !== editable?.id);
  useEffect(() => setPicked([]), [activePlaylistId, activeView]);

  const addSongsTo = (id: string) => {
    importCrate.current = id;
    crateInputRef.current?.click();
  };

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

    // 2. BPM Match Filter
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

    const [, , low, high] = BPM_RANGES.find(([id]) => id === bpmRange)!;
    if (bpmRange !== 'all') result = result.filter((t) => Math.round(t.bpm) >= low && Math.round(t.bpm) < high);
    if (keyPick !== 'all') result = result.filter((t) => t.camelotKey === keyPick);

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
          comparison = a.camelotKey.localeCompare(b.camelotKey, undefined, { numeric: true }) || a.bpm - b.bpm;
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
    bpmRange,
    keyPick,
  ]);

  const pickedSongs = filteredAndSortedTracks.filter((t) => picked.includes(t.id));
  const togglePicked = (id: string, range: boolean) => {
    const ids = filteredAndSortedTracks.map((t) => t.id);
    const from = lastPicked.current ? ids.indexOf(lastPicked.current) : -1;
    lastPicked.current = id;
    setPicked((list) => {
      if (range && from >= 0) {
        const to = ids.indexOf(id);
        return [...new Set([...list, ...ids.slice(Math.min(from, to), Math.max(from, to) + 1)])];
      }
      return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    });
  };

  // Handle column header click for sorting
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // Library keyboard shortcuts
  const libraryKeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  libraryKeyRef.current = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 'f') {
      e.preventDefault();
      document.getElementById('library-search-input')?.focus();
      return;
    }
    if (shortcutBlocked(e) || e.repeat) return;
    const sorts: Record<string, SortField> = { b: 'bpm', k: 'key', t: 'title', a: 'artist' };
    if (sorts[key]) handleSort(sorts[key]);
    else if (key === 'f') toggleFilters();
    else if (key === 'r') resetFilters();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => libraryKeyRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Toggle single right utility panel
  const toggleUtilityPanel = (panel: UtilityPanelType) => {
    setActiveUtilityPanel((prev) => (prev === panel ? 'none' : panel));
  };

  // Drag & Drop of audio files
  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setIsDraggingOver(true);
  };

  const handleDragLeave = () => {
    setIsDraggingOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    setIsDraggingOver(false);
    setIsLoadingFiles(true);
    try {
      await onAddTracksFromFiles(await itemsFromDrop(e.dataTransfer));
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setIsLoadingFiles(true);
      const files = Array.from(e.target.files);
      e.target.value = ''; // lets the same folder be picked again
      await onAddTracksFromFiles(files);
      setIsLoadingFiles(false);
    }
  };

  // Serato Analyze Files Action
  const handleAnalyzeFiles = async () => {
    if (isAnalyzing) return;
    setIsAnalyzing(true);
    setAnalyzeProgress(0);
    setAnalyzedCount(0);
    let total = 0;
    try {
      await onAnalyzeLibrary((done, count) => {
        total = count;
        setAnalyzeTotal(total);
        setAnalyzedCount(done);
        setAnalyzeProgress(Math.round((done / count) * 100));
      });
    } finally {
      setIsAnalyzing(false);
    }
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

  const handlePreviewFrom = (track: Track, offset: number) => {
    audioEngine.playPreviewTrack(track, offset * track.duration);
    setPreviewTrackId(track.id);
    setPreviewOffset(offset);
  };

  // Move the preview marker along the waveform
  useEffect(() => {
    if (!previewTrackId) return;
    const duration = tracks.find((t) => t.id === previewTrackId)?.duration || 1;
    const timer = setInterval(() => {
      setPreviewOffset((pos) => {
        const next = pos + 0.25 / duration;
        if (next < 1) return next;
        audioEngine.stopPreviewTrack();
        setPreviewTrackId(null);
        return 0;
      });
    }, 250);
    return () => clearInterval(timer);
  }, [previewTrackId, tracks]);

  // Add to Serato Prepare
  const handleAddToPrepare = (track: Track) => {
    if (!prepareTracks.some((t) => t.id === track.id)) {
      setPrepareIds((prev) => [...prev, track.id]);
    }
    // Briefly notify or ensure prepare count is visible
  };

  const handleRemoveFromPrepare = (trackId: string) => {
    setPrepareIds((prev) => prev.filter((id) => id !== trackId));
  };

  const handleClearPrepare = () => {
    setPrepareIds([]);
  };

  useEffect(() => {
    if (!openQueue) return;
    setActiveUtilityPanel('queue');
    return () => setActiveUtilityPanel('none');
  }, [openQueue]);

  // Handle Enqueue to Automix with instant feedback
  const handleEnqueueTrack = (track: Track, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (onEnqueueAutomix) {
      onEnqueueAutomix(track);
      setEnqueuedFeedbackId(track.id);
      setTimeout(() => setEnqueuedFeedbackId(null), 1500);
      // If no utility panel open, reveal queue for reassurance
      if (activeUtilityPanel === 'none') {
        setActiveUtilityPanel('queue');
      }
    }
  };

  // Load track to Deck with history logging
  const handleLoadTrack = (deckId: 'A' | 'B' | 'C' | 'D', track: Track) => {
    audioEngine.stopPreviewTrack();
    setPreviewTrackId(null);

    logPlayed(track, deckId);
    setPlayedTrackIds((prev) => new Set(prev).add(track.id));

    onLoadTrackToDeck(deckId, track);
  };

  // Songs dragged onto a deck belong in the history too
  useEffect(() => {
    if (!droppedLoad) return;
    const { track, deckId } = droppedLoad;
    logPlayed(track, deckId);
    setPlayedTrackIds((prev) => new Set(prev).add(track.id));
  }, [droppedLoad?.n]);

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
  const totalDurationSecs = filteredAndSortedTracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const totalHours = Math.floor(totalDurationSecs / 3600);
  const totalMins = Math.floor((totalDurationSecs % 3600) / 60);

  // Selected track details for inspector & status bar
  const selectedTrack = tracks.find((t) => t.id === selectedTrackId) || filteredAndSortedTracks[0];

  // Evaluate harmonic compatibility for a given track against the playing track
  const evaluateTrackCompatibility = useCallback((track: Track) => {
    if (!activePlayingTrack) return { status: 'UNKNOWN', label: 'Neutral', color: 'text-slate-400' };
    const evalRes = evaluateHarmonicMix(activePlayingTrack.camelotKey, track.camelotKey);
    const bpmDiff = Math.abs(track.bpm - activePlayingTrack.bpm);
    if (evalRes.status === 'PERFECT') {
      return { status: 'PERFECT', label: 'Perfect Match', color: 'text-emerald-400' };
    }
    if (evalRes.status === 'COMPATIBLE') {
      return { status: 'HARMONIC', label: 'Harmonic Mix', color: 'text-cyan-400' };
    }
    if (evalRes.status === 'ENERGY_BOOST') {
      return { status: 'BOOST', label: '+1 Energy Boost', color: 'text-amber-400' };
    }
    if (bpmDiff <= 3) {
      return { status: 'TEMPO', label: 'Tempo Match', color: 'text-sky-300' };
    }
    return { status: 'CLASH', label: 'Key Clash', color: 'text-slate-500' };
  }, [activePlayingTrack]);

  return (
    <div
      id="library-manager"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`library-manager h-full flex-1 grow min-h-0 min-w-0 bg-[#0a0c10] border ${
        isDraggingOver ? 'border-cyan-400 bg-cyan-950/20' : 'border-slate-800'
      } rounded-lg p-1.5 flex flex-col gap-1 overflow-hidden transition-colors font-mono select-none ${customClassName || ''}`}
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
        ref={crateInputRef}
        id="crate-file-input"
        type="file"
        multiple
        accept="audio/*,.mp3,.wav,.flac,.aac,.ogg,.m4a"
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (!files.length) return;
          const crateId = importCrate.current;
          setIsLoadingFiles(true);
          try {
            const added = (await onAddTracksFromFiles(files)) as Track[];
            onAddToCrate(crateId, added);
          } finally {
            setIsLoadingFiles(false);
          }
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFileInputChange}
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />
      {isSmartOpen && (
        <SmartCrateModal
          isOpen
          onClose={() => setIsSmartOpen(false)}
          tracks={tracks}
          onCreateSmartCrate={(name, criteria) => onCreatePlaylist(name, criteria)}
        />
      )}
      <input
        ref={jsonImportRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={onImportLibrary}
      />

      {/* ========================================================================= */}
      {/* 1. TOP TOOLBAR & UTILITIES STRIP                                         */}
      {/* ========================================================================= */}
      <div className="lib-toolbar flex flex-wrap items-center justify-between gap-1 border-b border-slate-800/90 pb-1 shrink-0">
        {/* Left: Crate Drawer Toggle + View Tabs + Drive Indicator */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Crate Tree Drawer Toggle Button */}
          <button
            id="btn-toggle-crates"
            onClick={() => setIsCratesVisible((prev) => !prev)}
            className={`px-2.5 py-1 rounded text-xs font-bold transition-colors flex items-center gap-1.5 border cursor-pointer ${
              isCratesVisible
                ? 'bg-slate-800 text-cyan-400 border-cyan-500/50'
                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
            }`}
            title="Show or hide crates"
          >
            <Folder className="w-3.5 h-3.5" />
            <span>CRATES</span>
          </button>

          {/* View Mode Toggle Buttons */}
          <div className="flex items-center bg-slate-900/90 p-0.5 rounded border border-slate-800 text-xs">
            <button
              onClick={() => setActiveView('crates')}
              className={`px-2 py-0.5 rounded font-bold transition-colors ${
                activeView === 'crates'
                  ? 'bg-cyan-600 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              ALL SONGS
            </button>
            <button
              onClick={() => {
                setActiveView('prepare');
                toggleUtilityPanel('prepare');
              }}
              className={`px-2 py-0.5 rounded font-bold transition-colors flex items-center gap-1 ${
                activeView === 'prepare' || activeUtilityPanel === 'prepare'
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
              onClick={() => {
                setActiveView('history');
                toggleUtilityPanel('history');
              }}
              className={`px-2 py-0.5 rounded font-bold transition-colors flex items-center gap-1 ${
                activeView === 'history' || activeUtilityPanel === 'history'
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
              className={`px-2 py-0.5 rounded font-bold transition-colors ${
                activeView === 'files'
                  ? 'bg-sky-600 text-slate-950 shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              FILES
            </button>
          </div>

        </div>

        {/* Center: Search Field with Scope & Clear */}
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[280px] max-w-xl">
          <div className="relative flex-1 min-w-[130px]">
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
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Search Scope Filter */}
          <select
            value={searchScope}
            onChange={(e) => setSearchScope(e.target.value as SearchScope)}
            className="bg-[#12151d] border border-slate-700/80 rounded px-1.5 py-1 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 shrink-0"
            title="Filter search field"
          >
            <option value="all">All Fields</option>
            <option value="title">Song Title</option>
            <option value="artist">Artist</option>
            <option value="bpm">BPM</option>
            <option value="key">Key</option>
            <option value="genre">Genre</option>
          </select>

          {/* BPM Match Filter */}
          <select
            value={bpmMatchFilter}
            onChange={(e) => setBpmMatchFilter(e.target.value as any)}
            className="hidden sm:block bg-[#12151d] border border-slate-700/80 rounded px-1.5 py-1 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 shrink-0"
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
            className="hidden lg:block bg-[#12151d] border border-slate-700/80 rounded px-1.5 py-1 text-xs text-slate-300 focus:outline-none focus:border-cyan-400 shrink-0"
            title="Harmonic mixing key compatibility filter"
          >
            <option value="all">All Keys</option>
            <option value="deckA">Harmonic Deck 1 ({deckACamelotKey})</option>
            <option value="deckB">Harmonic Deck 2 ({deckBCamelotKey})</option>
          </select>
        </div>

        {/* Right: Actions, Font Sizer, Utility Panel Selectors, Maximize */}
        <div className="flex items-center gap-1.5 flex-wrap justify-end ml-auto">
          <button
            id="btn-filter-bar"
            type="button"
            onClick={toggleFilters}
            aria-pressed={showFilters}
            className={`px-2 py-1 rounded text-xs font-bold border cursor-pointer ${showFilters ? 'bg-cyan-950 text-cyan-300 border-cyan-500' : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'}`}
            title="Show or hide Filter by (F)"
          >
            Filter by
          </button>

          {/* Analyze Files */}
          <button
            id="btn-analyze-files"
            onClick={handleAnalyzeFiles}
            disabled={isAnalyzing}
            className={`px-2 py-1 rounded text-xs font-bold flex items-center gap-1 border transition-all cursor-pointer ${
              isAnalyzing
                ? 'bg-amber-950/80 text-amber-300 border-amber-500'
                : 'bg-slate-900 hover:bg-slate-800 text-amber-400 border-amber-500/40 hover:border-amber-400'
            }`}
            title="Analyze: work out BPM, beat grid and key"
          >
            <Activity className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin text-amber-400' : 'text-amber-400'}`} />
            <span className="hidden sm:inline">
              {isAnalyzing ? `[${analyzedCount}/${analyzeTotal}] ${analyzeProgress}%` : 'Analyze'}
            </span>
          </button>

          {/* Serato Font Size Controls (A- / A / A+) */}
          <div className="hidden sm:flex items-center bg-slate-900 border border-slate-800 rounded p-0.5 text-[11px] text-slate-400">
            <button
              onClick={() => setFontSizeMode('sm')}
              className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${fontSizeMode === 'sm' ? 'bg-slate-800 text-cyan-300' : 'hover:text-white'}`}
              title="Compact font size"
            >
              A-
            </button>
            <button
              onClick={() => setFontSizeMode('md')}
              className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${fontSizeMode === 'md' ? 'bg-slate-800 text-cyan-300' : 'hover:text-white'}`}
              title="Standard font size"
            >
              A
            </button>
            <button
              onClick={() => setFontSizeMode('lg')}
              className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${fontSizeMode === 'lg' ? 'bg-slate-800 text-cyan-300' : 'hover:text-white'}`}
              title="Large font size"
            >
              A+
            </button>
          </div>

          {/* Import Files */}
          <button
            id="btn-import-audio-files"
            onClick={() => fileInputRef.current?.click()}
            className="px-2 py-1 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 rounded text-xs flex items-center gap-1 transition-colors cursor-pointer"
            title="Import audio files from hard drive"
          >
            <Upload className="w-3 h-3 text-cyan-400" />
            <span className="hidden md:inline">+ Files</span>
          </button>

          {/* UTILITY PANELS SELECTOR GROUP */}
          <div className="flex items-center bg-slate-900/90 border border-slate-800 rounded p-0.5 gap-0.5">
            {/* 1. Queue Panel Toggle */}
            <button
              id="btn-toggle-queue-panel"
              onClick={() => toggleUtilityPanel('queue')}
              className={`px-2 py-1 rounded text-xs flex items-center gap-1 font-bold transition-all cursor-pointer ${
                activeUtilityPanel === 'queue'
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-500'
                  : automixQueue.length > 0
                  ? 'text-emerald-400 hover:bg-slate-800'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
              title="Automix Live Queue & Compatibility Panel"
            >
              <Zap className="w-3 h-3 text-emerald-400" />
              <span>Queue</span>
              {automixQueue.length > 0 && (
                <span className="px-1 py-0.2 rounded-full text-[9px] bg-emerald-500 text-slate-950 font-black">
                  {automixQueue.length}
                </span>
              )}
            </button>

            {/* 2. CoverFlow Carousel Toggle */}
            <button
              id="btn-toggle-coverflow"
              onClick={() => toggleUtilityPanel('coverflow')}
              className={`px-2 py-1 rounded text-xs flex items-center gap-1 transition-all cursor-pointer ${
                activeUtilityPanel === 'coverflow'
                  ? 'bg-cyan-950 text-cyan-300 border border-cyan-500 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
              title="Toggle 3D Album CoverFlow Carousel Panel"
            >
              <Disc3 className="w-3 h-3 text-cyan-400" />
              <span className="tb-label">CoverFlow</span>
            </button>

            {/* 4. Track Inspector Toggle */}
            <button
              id="btn-toggle-inspector"
              onClick={() => toggleUtilityPanel('detail')}
              className={`px-2 py-1 rounded text-xs flex items-center gap-1 transition-all cursor-pointer ${
                activeUtilityPanel === 'detail'
                  ? 'bg-purple-950 text-purple-300 border border-purple-500 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
              title="Track Detail & Harmonic Inspector"
            >
              <Info className="w-3 h-3 text-purple-400" />
              <span className="tb-label">Inspect</span>
            </button>

            {/* Close utility panel button if one is open */}
            {activeUtilityPanel !== 'none' && (
              <button
                onClick={() => setActiveUtilityPanel('none')}
                className="p-1 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                title="Collapse right utility panel"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Maximize / Restore Library Toggle */}
          {onToggleLibraryMaximize && (
            <button
              id="btn-toggle-maximize-library"
              onClick={onToggleLibraryMaximize}
              className={`p-1 rounded border transition-colors cursor-pointer ${
                isLibraryMaximized
                  ? 'bg-cyan-950 text-cyan-300 border-cyan-500 font-bold'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border-slate-800 hover:text-white'
              }`}
              title={isLibraryMaximized ? 'Restore normal workstation view' : 'Maximize library full height'}
            >
              {isLibraryMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            id="btn-import-library"
            onClick={() => jsonImportRef.current?.click()}
            className="p-1 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 rounded transition-colors cursor-pointer"
            title="Restore crates, ratings and cue points from a backup file"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>

          {/* Export JSON backup */}
          <button
            id="btn-export-library"
            onClick={onExportLibrary}
            className="p-1 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 rounded transition-colors cursor-pointer"
            title="Back up crates, ratings and cue points to a file"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showFilters && (
        <div id="library-filter-bar" className="lib-filters">
          <div role="group" aria-label="Sort by">
            <span>Sort by</span>
            {SORTS.map(([field, direction, label]) => {
              const on = sortField === field && (field === 'index' || sortDirection === direction);
              return <button key={label} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => { setSortField(field); setSortDirection(direction); }}>{label}</button>;
            })}
          </div>
          <div role="group" aria-label="BPM">
            <span>BPM</span>
            {BPM_RANGES.map(([id, label]) => <button key={id} type="button" className={bpmRange === id ? 'on' : ''} aria-pressed={bpmRange === id} onClick={() => setBpmRange(id)}>{label}</button>)}
          </div>
          <div>
            <span>Key</span>
            <select id="filter-key" aria-label="Key" value={keyPick} onChange={(e) => setKeyPick(e.target.value)}>
              <option value="all">All keys</option>
              {CAMELOT_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <button type="button" id="btn-filter-reset" onClick={resetFilters}>Reset</button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* EMBEDDED AUTOMIX LIVE CONTROL ROW (When active or toggled)               */}
      {/* ========================================================================= */}
      {(isAutomixVisible || (automixState && automixState.isActive)) &&
        automixState &&
        onMiniPause &&
        onMiniResume &&
        onMiniSkip &&
        onMiniTransitionModeChange && (
          <div className="shrink-0 mb-0.5">
            <AutomixToolbarControl
              automixState={automixState}
              onPause={onMiniPause}
              onResume={onMiniResume}
              onSkip={onMiniSkip}
              onStop={onMiniStop}
              onTransitionModeChange={onMiniTransitionModeChange}
              isExpanded={isAutomixVisible}
              onToggleExpand={onToggleAutomixControl || (() => setShowAutomixInternal(!showAutomixInternal))}
            />
          </div>
        )}

      {/* ========================================================================= */}
      {/* 2. MAIN WORKSPACE: SERATO CRATE TREE + ACTIVE VIEW PANE + UTILITY PANEL   */}
      {/* ========================================================================= */}
      <div className="library-main-content flex-1 grow flex flex-col md:flex-row gap-1.5 min-h-0 overflow-hidden">
        {/* Left: Serato Crate Tree Navigation (Collapsible) */}
        {isCratesVisible && (
          <div
            className="w-full md:w-[var(--crates-width)] shrink-0 flex flex-col min-h-0 overflow-hidden"
            style={{ '--crates-width': `${cratesWidth}px` } as React.CSSProperties}
          >
            <CrateTree
              playlists={playlists}
              activePlaylistId={activePlaylistId}
              onSelectPlaylist={onSelectPlaylist}
              onCreate={(name, options) => onCreatePlaylist(name, undefined, options)}
              onCreateSmart={() => setIsSmartOpen(true)}
              onRename={onRenamePlaylist}
              onDelete={onDeletePlaylist}
              onMove={onMovePlaylist}
              onShift={onShiftPlaylist}
              onAddSongs={addSongsTo}
              onImportFolder={() => folderInputRef.current?.click()}
              onDropSong={onDropOnCrate}
              totalTrackCount={tracks.length}
              prepareCount={prepareTracks.length}
              historyCount={historyItems.length}
              activeView={activeView}
              onSelectView={(v) => {
                setActiveView(v);
                if (v === 'prepare') setActiveUtilityPanel('prepare');
                if (v === 'history') setActiveUtilityPanel('history');
                if (v === 'djfx' || v === 'spotify') setActiveUtilityPanel('none');
                // Spotify needs the room, so it opens in the full library
                if (v === 'spotify' && !isLibraryMaximized) onToggleLibraryMaximize?.();
              }}
              djDeck={djDeck}
              onDjDeck={setDjDeck}
            />
          </div>
        )}

        {isCratesVisible && (
          <div
            id="crates-resize-handle"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize folders and crates"
            aria-valuenow={cratesWidth}
            aria-valuemin={180}
            aria-valuemax={480}
            tabIndex={0}
            title="Drag to widen folders and crates (double-click to reset)"
            onPointerDown={startCratesResize}
            onDoubleClick={() => resizeCrates(244)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              e.stopPropagation();
              resizeCrates(cratesWidth + (e.key === 'ArrowRight' ? 20 : -20));
            }}
            className="hidden md:block w-1.5 -mx-0.5 shrink-0 self-stretch rounded cursor-col-resize touch-none bg-slate-800 hover:bg-cyan-500 focus-visible:bg-cyan-500"
          />
        )}

        {/* Center / Primary View */}
        {activeView === 'djfx' ? (
          <DjFxManager deck={djDeck} onDeck={setDjDeck} />
        ) : activeView === 'spotify' ? (
          <SpotifyPane
            tracks={tracks}
            queue={automixState?.isActive ? [...automixQueue, ...tracks.filter((t) => t.id === deckATrackId || t.id === deckBTrackId)] : automixQueue}
            onAddToAutomix={onEnqueueAutomix && ((songs) => songs.forEach(onEnqueueAutomix))}
            crates={playlists.filter((p) => p.isCustom && p.iconType !== 'folder')}
            onCreateCrate={(name, songs) => onCreatePlaylist(name, undefined, { tracks: songs })}
            onMakeCrate={(name, songs) => {
              onCreatePlaylist(name, undefined, { tracks: songs });
              setActiveView('crates');
            }}
          />
        ) : activeView === 'files' ? (
          /* Add music from any drive */
          <div className="lib-table flex-1 flex flex-col items-center justify-center gap-3 text-center bg-[#0b0e14] rounded-md border-2 border-dashed border-slate-700 p-4 font-mono text-xs overflow-y-auto min-h-0">
            <HardDrive className="w-8 h-8 text-cyan-400 shrink-0" />
            <span className="text-sm font-bold text-slate-200">Add music from this computer or another drive</span>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={() => folderInputRef.current?.click()}
                className="px-3 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded flex items-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                <span>Choose a folder</span>
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 font-bold rounded flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Choose songs</span>
              </button>
            </div>
            <span className="text-slate-400 max-w-md">
              You can also drag folders from File Explorer onto the library. Each folder becomes a crate.
            </span>
          </div>
        ) : (
          /* Main Serato DJ Table Grid */
          <div className="lib-table flex-1 bg-[#0b0e14] rounded-md border border-slate-800/80 flex flex-col overflow-hidden min-w-0 min-h-0">
            {picked.length > 0 && pickedSongs.length > 0 ? (
              <div className="lib-actions" id="selection-bar">
                <strong>{pickedSongs.length} selected</strong>
                <select value="" aria-label="Add to crate" onChange={(e) => { onAddToCrate(e.target.value, pickedSongs); setPicked([]); }}>
                  <option value="" disabled>Add to crate…</option>
                  {targetCrates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {editable && (
                  <>
                    <select value="" aria-label="Move to crate" onChange={(e) => { onAddToCrate(e.target.value, pickedSongs); onRemoveFromCrate(editable.id, picked); setPicked([]); }}>
                      <option value="" disabled>Move to crate…</option>
                      {targetCrates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <button type="button" id="btn-remove-from-crate" className="lib-key" onClick={() => { onRemoveFromCrate(editable.id, picked); setPicked([]); }}>Remove from crate</button>
                  </>
                )}
                {onEnqueueAutomix && <button type="button" className="lib-key" onClick={() => { pickedSongs.forEach((t) => onEnqueueAutomix(t)); setPicked([]); }}>Add to Auto Mix</button>}
                <button type="button" id="btn-prepare-stems" className="lib-key" onClick={() => { prepareStems(pickedSongs); setPicked([]); }} title="Split these songs into vocals, drums, bass and melody">Prepare stems</button>
                <button type="button" className="lib-key lib-key--danger" onClick={() => { onRemoveTracks(pickedSongs); setPicked([]); }} disabled={!pickedSongs.some((t) => t.source === 'local')}>Delete from library</button>
                <span className="lib-spacer" />
                <button type="button" className="lib-key" onClick={() => setPicked([])}>Clear</button>
              </div>
            ) : openCrate ? (
              <div className="lib-actions" id="crate-bar">
                <strong>{openCrate.name}</strong>
                <span className="lib-muted">{openCrate.id === STEMS_CRATE ? `${openCrate.tracks.filter((t) => stems.saved[t.id]).length} of ${openCrate.tracks.length} songs have stems. Drop songs here before you play.` : isFolder(openCrate) ? 'Folder: every song in the crates inside' : openCrate.smartCriteria ? 'Smart crate: fills itself' : 'Tick songs to move or remove them'}</span>
                <span className="lib-spacer" />
                {openCrate.id === STEMS_CRATE && openCrate.tracks.some((t) => !stems.saved[t.id] && !stems.queue.includes(t.id)) && <button type="button" id="btn-stems-now" className="lib-key lib-key--go" onClick={() => prepareStems(openCrate.tracks)}>Prepare now</button>}
                {editable && <button type="button" id="btn-crate-add-songs" className="lib-key lib-key--go" onClick={() => addSongsTo(editable.id)}><Upload className="w-3.5 h-3.5" />Add songs from PC</button>}
              </div>
            ) : null}
            {/* Serato Table Column Headers - Sticky, with explicit flex columns to prevent truncation */}
            <div className="lib-head sticky top-0 z-10 bg-[#12151e] border-b border-slate-800 px-3 py-1.5 flex items-center gap-2 text-[10px] text-slate-400 font-bold uppercase tracking-wider select-none shrink-0">
              <input
                type="checkbox"
                className="lib-tick"
                aria-label="Select all songs"
                checked={pickedSongs.length > 0 && pickedSongs.length === filteredAndSortedTracks.length}
                onChange={(e) => setPicked(e.target.checked ? filteredAndSortedTracks.map((t) => t.id) : [])}
              />
              {/* # Index / Played / Color */}
              <div className="w-12 shrink-0 flex items-center gap-1">
                <button
                  onClick={() => handleSort('index')}
                  className="hover:text-cyan-300 flex items-center gap-0.5 cursor-pointer"
                >
                  <span>#</span>
                  {sortField === 'index' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Status / Automix Ready */}
              <div className="w-6 shrink-0 text-center" title="Track Status">
                <span>ST</span>
              </div>

              {/* Song Title & Artist */}
              <div className="flex-1 min-w-[150px] flex items-center gap-2">
                <button
                  onClick={() => handleSort('title')}
                  className="hover:text-cyan-300 flex items-center gap-0.5 cursor-pointer"
                >
                  <span>SONG TITLE</span>
                  {sortField === 'title' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
                <span className="text-slate-600">/</span>
                <button
                  onClick={() => handleSort('artist')}
                  className="hover:text-cyan-300 flex items-center gap-0.5 cursor-pointer"
                >
                  <span>ARTIST</span>
                  {sortField === 'artist' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* BPM */}
              <div className="w-14 shrink-0 text-center">
                <button
                  onClick={() => handleSort('bpm')}
                  className="hover:text-cyan-300 flex items-center justify-center gap-0.5 w-full cursor-pointer"
                >
                  <span>BPM</span>
                  {sortField === 'bpm' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Key / Camelot */}
              <div className="w-36 shrink-0 text-center">
                <button
                  onClick={() => handleSort('key')}
                  className="hover:text-cyan-300 flex items-center justify-center gap-0.5 w-full cursor-pointer"
                >
                  <span>KEY</span>
                  {sortField === 'key' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Genre (Hidden on small screens) */}
              <div className="w-20 shrink-0 text-left hidden xl:block">
                <button
                  onClick={() => handleSort('genre')}
                  className="hover:text-cyan-300 flex items-center gap-0.5 cursor-pointer"
                >
                  <span>GENRE</span>
                  {sortField === 'genre' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Energy Level (Hidden on md and below) */}
              <div className="w-12 shrink-0 text-center hidden 2xl:block" title="Energy Level">
                <span>ENRG</span>
              </div>

              {/* Duration Time */}
              <div className="w-12 shrink-0 text-center">
                <button
                  onClick={() => handleSort('duration')}
                  className="hover:text-cyan-300 flex items-center justify-center gap-0.5 w-full cursor-pointer"
                >
                  <span>TIME</span>
                  {sortField === 'duration' && (sortDirection === 'asc' ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />)}
                </button>
              </div>

              {/* Overview Waveform (Hidden on small screens) */}
              <div className="w-24 2xl:w-32 shrink-0 text-center hidden lg:block">
                <span>WAVEFORM</span>
              </div>

              {/* Actions: Load Decks + Auto Queue */}
              <div className="w-36 shrink-0 text-right pr-1">
                <span>LOAD / QUEUE</span>
              </div>
            </div>

            {/* Table Rows Body - Primary Scroll Owner */}
            <div
              id="track-table-scroll-container"
              className={`library-track-list-scroll flex-1 overflow-y-auto divide-y divide-slate-800/40 min-h-0 ${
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
                  <span className="font-semibold text-slate-400">{tracks.length === 0 ? 'Your library is empty' : 'No tracks found'}</span>
                  <span className="text-[11px] text-slate-600">
                    {tracks.length === 0 ? 'Add songs with + Files, or drag a folder onto this window.' : 'Try Reset in Filter by, or clear the search box.'}
                  </span>
                </div>
              ) : (
                filteredAndSortedTracks.map((track, idx) => {
                  const isLoadedOnDeckA = deckATrackId === track.id;
                  const isLoadedOnDeckB = deckBTrackId === track.id;
                  const isPlayed = playedTrackIds.has(track.id);
                  const isSelected = selectedTrackId === track.id;
                  const isAuditioning = previewTrackId === track.id;
                  const isInQueue = automixQueue.some((q) => q.id === track.id);
                  const isJustEnqueued = enqueuedFeedbackId === track.id;

                  // Harmonic compatibility evaluation
                  const compat = evaluateTrackCompatibility(track);

                  // Serato row striping
                  const rowBg = isLoadedOnDeckA
                    ? 'bg-purple-950/40 border-l-2 border-l-purple-400'
                    : isLoadedOnDeckB
                    ? 'bg-blue-950/40 border-l-2 border-l-blue-400'
                    : isSelected
                    ? 'bg-slate-800/80 border-l-2 border-l-slate-400'
                    : idx % 2 === 0
                    ? 'bg-[#0d1017]'
                    : 'bg-[#0b0e14]';

                  return (
                    <div
                      key={track.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(TRACK_DRAG_TYPE, track.id);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      title="Drag onto a deck or a crate"
                      tabIndex={0}
                      onClick={() => setSelectedTrackId(track.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setSelectedTrackId(track.id);
                        if (e.key === ' ') {
                          e.preventDefault();
                          handleToggleAudition(track);
                        }
                      }}
                      className={`lib-row ${isLoadedOnDeckA ? 'lib-row--a' : isLoadedOnDeckB ? 'lib-row--b' : ''} ${isSelected || picked.includes(track.id) ? 'lib-row--on' : ''} px-3 py-1.5 flex items-center gap-2 transition-colors group relative cursor-pointer hover:bg-slate-800/70 focus-visible:ring-1 focus-visible:ring-cyan-400 focus-visible:outline-none ${rowBg}`}
                    >
                      <input
                        type="checkbox"
                        className="lib-tick"
                        aria-label={`Select ${track.title}`}
                        checked={picked.includes(track.id)}
                        onClick={(e) => { e.stopPropagation(); togglePicked(track.id, e.shiftKey); }}
                        onKeyDown={(e) => e.stopPropagation()}
                        onChange={() => {}}
                      />
                      {/* # Index / Played circle / Color Tag */}
                      <div className="w-12 shrink-0 flex items-center gap-1.5">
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
                            className="w-2.5 h-2.5 rounded-sm shrink-0 border border-slate-700 hover:scale-125 transition-transform cursor-pointer"
                            style={{
                              backgroundColor: track.colorTag || track.accentColor || '#38bdf8',
                            }}
                            title="Click to assign a color tag"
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
                                  className="w-3.5 h-3.5 rounded-sm border border-slate-700 hover:scale-125 transition-transform cursor-pointer"
                                  style={{ backgroundColor: c.color }}
                                  title={c.name}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Status: Ready dot / Automix eligible */}
                      <div className="w-6 shrink-0 flex items-center justify-center">
                        {track.bpm && track.camelotKey ? (
                          <span
                            className="w-2 h-2 rounded-full bg-emerald-400/80"
                            title="Fully analyzed (BPM & Beatgrid ready for Automix)"
                          />
                        ) : (
                          <span
                            className="w-2 h-2 rounded-full bg-slate-600"
                            title="Unanalyzed track"
                          />
                        )}
                      </div>

                      {/* Song Title & Artist + Audition Icon */}
                      <div className="flex-1 min-w-[150px] flex items-center gap-2 truncate">
                        {/* Quick Audition Cue Button on Hover */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleAudition(track);
                          }}
                          className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                            isAuditioning
                              ? 'bg-cyan-500 text-slate-950 font-bold'
                              : 'text-slate-500 hover:text-cyan-300 hover:bg-slate-700 opacity-0 group-hover:opacity-100'
                          }`}
                          title={isAuditioning ? 'Stop Audition' : 'Cue Audition Track'}
                        >
                          <Headphones className="w-3 h-3" />
                        </button>

                        {track.source === 'local' && onRemoveTrack && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveTrack(track);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            className="p-1 rounded shrink-0 cursor-pointer text-slate-500 hover:text-red-400 hover:bg-slate-700 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                            title="Remove from library"
                            aria-label={`Remove ${track.title} from library`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}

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
                              <span className="px-1 py-0.2 rounded text-[9px] font-black bg-purple-500 text-slate-950 shrink-0">
                                DECK 1
                              </span>
                            )}
                            {isLoadedOnDeckB && (
                              <span className="px-1 py-0.2 rounded text-[9px] font-black bg-blue-500 text-slate-950 shrink-0">
                                DECK 2
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-400 group-hover:text-slate-300 truncate">
                            {track.artist}
                          </span>
                        </div>
                      </div>

                      {/* BPM (Highlighted if matching Deck A) */}
                      <button type="button" data-edit="bpm" title={track.bpmLocked ? 'BPM set by hand. Click to edit.' : 'Click to correct the BPM'} onClick={(e) => { e.stopPropagation(); setEditingId(track.id); }} onDoubleClick={(e) => e.stopPropagation()} className="lz-cell w-14 shrink-0 text-center">
                        <span
                          className={`font-bold font-mono px-1 py-0.5 rounded text-[11px] ${
                            Math.abs(track.bpm - deckABpm) <= 0.5
                              ? 'text-emerald-400 bg-emerald-950/60 border border-emerald-800/80'
                              : 'text-slate-200'
                          }`}
                        >
                          {track.bpm.toFixed(1)}{track.bpmLocked ? '*' : ''}
                        </span>
                      </button>

                      {/* Serato Camelot Key Badge */}
                      <button type="button" data-edit="key" title={track.keyLocked ? 'Key set by hand. Click to edit.' : 'Click to correct the key'} onClick={(e) => { e.stopPropagation(); setEditingId(track.id); }} onDoubleClick={(e) => e.stopPropagation()} className="lz-cell w-36 shrink-0 text-center flex items-center justify-center">
                        <CamelotKeyBadge
                          camelotKey={track.camelotKey}
                          musicalKey={track.key}
                          deckAKey={deckACamelotKey}
                          deckBKey={deckBCamelotKey}
                          size="sm"
                        />
                        {track.keyLocked ? '*' : ''}
                      </button>

                      {/* Genre */}
                      <div className="w-20 shrink-0 text-slate-400 group-hover:text-slate-300 truncate text-[11px] hidden xl:block">
                        {track.genre || 'Electronic'}
                      </div>

                      {/* Energy Level Bar */}
                      <div className="w-12 shrink-0 items-center justify-center hidden 2xl:flex" title={`Energy Level: ${track.energy ? Math.round(track.energy * 100) : 75}%`}>
                        <div className="w-9 h-1.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700/50">
                          <div
                            className="h-full bg-gradient-to-r from-cyan-500 to-amber-400"
                            style={{ width: `${track.energy ? track.energy * 100 : 75}%` }}
                          />
                        </div>
                      </div>

                      {/* Duration */}
                      <div className="w-12 shrink-0 text-center text-slate-400 font-mono text-[11px]">
                        {formatDuration(track.duration)}
                      </div>

                      {/* Overview Waveform (Serato 3-Band Color Waveform) */}
                      <div className="w-24 2xl:w-32 shrink-0 px-1 hidden lg:block">
                        <SeratoWaveformPreview
                          waveformData={track.waveformData}
                          accentColor={track.accentColor}
                          duration={track.duration}
                          previewOffset={isAuditioning ? previewOffset : 0}
                          isPlayingPreview={isAuditioning}
                          onScrubPreview={(percent) => handlePreviewFrom(track, percent)}
                        />
                      </div>

                      {/* Actions: Load Deck 1 / Deck 2 / [3, 4] + Auto Queue + Prepare */}
                      <div className="w-36 shrink-0 flex items-center justify-end gap-1">
                        {/* Load Deck 1 (A) */}
                        <button
                          id={`btn-load-a-${track.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleLoadTrack('A', track);
                          }}
                          className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-cyan-500 hover:text-slate-950 text-cyan-400 border border-cyan-700/70 text-[9px] font-extrabold transition-colors cursor-pointer"
                          title={`Load "${track.title}" to Deck 1 (A)`}
                          aria-label={`Load ${track.title} to Deck 1`}
                        >
                          1
                        </button>

                        {/* Load Deck 2 (B) */}
                        <button
                          id={`btn-load-b-${track.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleLoadTrack('B', track);
                          }}
                          className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-orange-500 hover:text-slate-950 text-orange-400 border border-orange-700/70 text-[9px] font-extrabold transition-colors cursor-pointer"
                          title={`Load "${track.title}" to Deck 2 (B)`}
                          aria-label={`Load ${track.title} to Deck 2`}
                        >
                          2
                        </button>

                        {/* Load Decks 3 & 4 (If 4-Deck Mode) */}
                        {isFourDeck && (
                          <>
                            <button
                              id={`btn-load-c-${track.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleLoadTrack('C', track);
                              }}
                              className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-emerald-500 hover:text-slate-950 text-emerald-400 border border-emerald-700/70 text-[9px] font-extrabold transition-colors cursor-pointer"
                              title={`Load "${track.title}" to Deck 3 (C)`}
                              aria-label={`Load ${track.title} to Deck 3`}
                            >
                              3
                            </button>
                            <button
                              id={`btn-load-d-${track.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleLoadTrack('D', track);
                              }}
                              className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-purple-500 hover:text-slate-950 text-purple-400 border border-purple-700/70 text-[9px] font-extrabold transition-colors cursor-pointer"
                              title={`Load "${track.title}" to Deck 4 (D)`}
                              aria-label={`Load ${track.title} to Deck 4`}
                            >
                              4
                            </button>
                          </>
                        )}

                        {/* Add to Automix Queue Button */}
                        <button
                          id={`btn-auto-enqueue-${track.id}`}
                          onClick={(e) => handleEnqueueTrack(track, e)}
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold flex items-center gap-0.5 transition-all cursor-pointer ${
                            isJustEnqueued
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                              : isInQueue
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-700 hover:bg-emerald-900'
                              : 'bg-slate-900 hover:bg-emerald-600 hover:text-slate-950 text-emerald-400 border-emerald-800/80'
                          }`}
                          title={isInQueue ? 'Already queued in Automix (Click to add duplicate)' : 'Enqueue in Automix playlist'}
                          aria-label={`Add ${track.title} to Automix queue`}
                        >
                          <Zap className="w-2.5 h-2.5" />
                          <span>{isJustEnqueued ? '✓' : '+Auto'}</span>
                        </button>

                        {/* Stage in Serato Prepare Crate */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddToPrepare(track);
                          }}
                          className="p-1 rounded text-slate-500 hover:text-amber-400 hover:bg-slate-800 transition-colors cursor-pointer"
                          title="Add to Prepare"
                          aria-label={`Add ${track.title} to Prepare crate`}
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

        {/* ========================================================================= */}
        {/* RIGHT UTILITY PANE (Single Active Panel: Queue / Prepare / History / etc) */}
        {/* ========================================================================= */}
        {activeUtilityPanel !== 'none' && (
          <div
            id="library-utility-panel"
            className={`lib-side w-full ${activeUtilityPanel === 'coverflow' ? 'md:w-[40%]' : 'md:w-80 lg:w-96'} bg-[#090b11] rounded-md border border-slate-800/90 flex flex-col font-mono text-xs select-none shrink-0 overflow-hidden min-h-0`}
          >
            {/* Panel Header Strip */}
            <div className="px-3 py-1.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                {activeUtilityPanel === 'queue' && (
                  <>
                    <Zap className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="font-bold text-emerald-300">AUTOMIX QUEUE</span>
                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-emerald-950 border border-emerald-800 text-emerald-300 font-bold">
                      {automixQueue.length}
                    </span>
                  </>
                )}
                {activeUtilityPanel === 'prepare' && (
                  <>
                    <Layers className="w-3.5 h-3.5 text-amber-400" />
                    <span className="font-bold text-amber-300">PREPARE CRATE</span>
                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-950 border border-amber-800 text-amber-300 font-bold">
                      {prepareTracks.length}
                    </span>
                  </>
                )}
                {activeUtilityPanel === 'history' && (
                  <>
                    <History className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="font-bold text-cyan-300">SESSION HISTORY</span>
                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-cyan-950 border border-cyan-800 text-cyan-300 font-bold">
                      {historyItems.length}
                    </span>
                  </>
                )}
                {activeUtilityPanel === 'coverflow' && (
                  <>
                    <Disc3 className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="font-bold text-cyan-300">3D COVERFLOW</span>
                  </>
                )}
                {activeUtilityPanel === 'sampler' && (
                  <>
                    <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400" />
                    <span className="font-bold text-orange-300">PERFORMANCE SAMPLER</span>
                  </>
                )}
                {activeUtilityPanel === 'detail' && (
                  <>
                    <Info className="w-3.5 h-3.5 text-purple-400" />
                    <span className="font-bold text-purple-300">TRACK INSPECTOR</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1">
                {activeUtilityPanel === 'queue' && automixQueue.length > 0 && (
                  <>
                    <button
                      onClick={onShuffleAutomixQueue}
                      className="p-1 text-slate-400 hover:text-cyan-300 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                      title="Shuffle queue"
                    >
                      <Shuffle className="w-3 h-3" />
                    </button>
                    <button
                      onClick={onClearAutomixQueue}
                      className="p-1 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded transition-colors cursor-pointer"
                      title="Clear queue"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </>
                )}
                <button
                  onClick={() => setActiveUtilityPanel('none')}
                  className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition-colors cursor-pointer"
                  title="Close panel"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Panel Body: Scrollable Content */}
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
              {/* 1. AUTOMIX QUEUE CONTENT */}
              {activeUtilityPanel === 'queue' && (
                <div className="p-2 flex flex-col gap-2 flex-1">
                  {/* Status Banner */}
                  <div className="p-2 bg-slate-900/80 border border-slate-800 rounded flex items-center justify-between text-[11px] shrink-0">
                    <div className="flex items-center gap-1.5">
                      <Radio className={`w-3.5 h-3.5 ${automixState?.isActive ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}`} />
                      <span className="text-slate-300">
                        {automixState?.isActive ? 'Automix: Live Playing' : 'Automix: Standby'}
                      </span>
                    </div>
                    {onStartAutomix && !automixState?.isActive && (
                      <button
                        onClick={onStartAutomix}
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-black text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Play className="w-2.5 h-2.5 fill-current" />
                        <span>Start Automix</span>
                      </button>
                    )}
                  </div>

                  {/* Active playing reference track */}
                  {activePlayingTrack && (
                    <div className="px-2 py-1.5 bg-[#0e121b] border border-cyan-900/60 rounded text-[11px] flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="text-cyan-400 font-bold text-[9px] uppercase">NOW PLAYING:</span>
                        <span className="text-white font-bold truncate">{activePlayingTrack.title}</span>
                      </div>
                      <span className="text-slate-400 font-mono text-[10px] shrink-0">
                        {activePlayingTrack.bpm.toFixed(1)} BPM [{activePlayingTrack.camelotKey}]
                      </span>
                    </div>
                  )}

                  {/* Queue Items List */}
                  {automixQueue.length === 0 ? (
                    <div className="p-6 text-center text-slate-500 flex flex-col items-center justify-center gap-2 flex-1">
                      <ListMusic className="w-8 h-8 text-slate-600" />
                      <span className="font-bold text-slate-400">Queue is empty</span>
                      <span className="text-[11px] text-slate-500 max-w-xs">
                        Click the <span className="text-emerald-400 font-bold">+Auto</span> button on any song in the library to enqueue it for intelligent harmonic automixing.
                      </span>
                    </div>
                  ) : (
                    <div className="flex-1 overflow-y-auto space-y-1 pr-1 min-h-0">
                      {automixQueue.map((track, qIdx) => {
                        const compat = evaluateTrackCompatibility(track);
                        return (
                          <div
                            key={`${track.id}-${qIdx}`}
                            className="p-1.5 bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800/80 rounded flex items-center justify-between gap-1.5 group transition-colors"
                          >
                            {/* Order & Song Info */}
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <span className="w-4 text-[10px] text-slate-500 font-bold shrink-0">
                                #{qIdx + 1}
                              </span>
                              <div className="flex flex-col min-w-0">
                                <span className="text-white font-bold truncate text-xs">
                                  {track.title}
                                </span>
                                <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                                  <span className="truncate">{track.artist}</span>
                                  <span>•</span>
                                  <span className="font-mono text-cyan-400">{track.bpm.toFixed(1)}</span>
                                  <span className={compat.color}>[{track.camelotKey}]</span>
                                </div>
                              </div>
                            </div>

                            {/* Reorder / Remove actions */}
                            <div className="flex items-center gap-1 shrink-0">
                              {/* Move Up */}
                              {onReorderAutomixQueue && qIdx > 0 && (
                                <button
                                  onClick={() => {
                                    const nextQ = [...automixQueue];
                                    const temp = nextQ[qIdx - 1];
                                    nextQ[qIdx - 1] = nextQ[qIdx];
                                    nextQ[qIdx] = temp;
                                    onReorderAutomixQueue(nextQ);
                                  }}
                                  className="p-1 text-slate-500 hover:text-cyan-300 hover:bg-slate-800 rounded cursor-pointer"
                                  title="Move up in queue"
                                >
                                  <ChevronUp className="w-3 h-3" />
                                </button>
                              )}

                              {/* Move Down */}
                              {onReorderAutomixQueue && qIdx < automixQueue.length - 1 && (
                                <button
                                  onClick={() => {
                                    const nextQ = [...automixQueue];
                                    const temp = nextQ[qIdx + 1];
                                    nextQ[qIdx + 1] = nextQ[qIdx];
                                    nextQ[qIdx] = temp;
                                    onReorderAutomixQueue(nextQ);
                                  }}
                                  className="p-1 text-slate-500 hover:text-cyan-300 hover:bg-slate-800 rounded cursor-pointer"
                                  title="Move down in queue"
                                >
                                  <ChevronDown className="w-3 h-3" />
                                </button>
                              )}

                              {/* Quick load to Deck 1 / 2 */}
                              <button
                                onClick={() => handleLoadTrack('A', track)}
                                className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-purple-500 hover:text-slate-950 text-purple-400 border border-purple-800 text-[9px] font-bold cursor-pointer"
                                title="Load to Deck 1"
                              >
                                1
                              </button>
                              <button
                                onClick={() => handleLoadTrack('B', track)}
                                className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-blue-500 hover:text-slate-950 text-blue-400 border border-blue-800 text-[9px] font-bold cursor-pointer"
                                title="Load to Deck 2"
                              >
                                2
                              </button>

                              {/* Remove */}
                              {onRemoveFromAutomixQueue && (
                                <button
                                  onClick={() => onRemoveFromAutomixQueue(track.id)}
                                  className="p-1 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded cursor-pointer"
                                  title="Remove from queue"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 2. PREPARE PANE CONTENT */}
              {activeUtilityPanel === 'prepare' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  <SeratoPreparePane
                    prepareTracks={prepareTracks}
                    onRemoveFromPrepare={handleRemoveFromPrepare}
                    onClearPrepare={handleClearPrepare}
                    onLoadTrackToDeck={handleLoadTrack}
                    deckACamelotKey={deckACamelotKey}
                    deckBCamelotKey={deckBCamelotKey}
                    isFourDeck={isFourDeck}
                  />
                </div>
              )}

              {/* 3. HISTORY PANE CONTENT */}
              {activeUtilityPanel === 'history' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  <SeratoHistoryPane
                    historyItems={historyItems}
                    onLoadTrackToDeck={handleLoadTrack}
                    onClearHistory={() => setHistory([])}
                    isFourDeck={isFourDeck}
                  />
                </div>
              )}

              {/* 4. COVERFLOW CAROUSEL CONTENT */}
              {activeUtilityPanel === 'coverflow' && (
                <div className="flex-1 min-h-0 flex flex-col p-2">
                  <CoverFlowCarousel
                    tracks={filteredAndSortedTracks}
                    selectedTrackId={selectedTrackId}
                    onSelectTrack={(track) => setSelectedTrackId(track.id)}
                    onLoadTrackToDeck={handleLoadTrack}
                    isFourDeck={isFourDeck}
                  />
                </div>
              )}

              {/* 6. TRACK DETAIL & HARMONIC INSPECTOR CONTENT */}
              {activeUtilityPanel === 'detail' && selectedTrack && (
                <div className="p-3 flex flex-col gap-3 flex-1 overflow-y-auto">
                  {/* Artwork / Title / Artist */}
                  <div className="flex gap-3 items-center">
                    <div className="w-14 h-14 rounded bg-slate-800 border border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                      <Music className="w-6 h-6 text-slate-500" />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-bold text-sm text-white truncate">{selectedTrack.title}</span>
                      <span className="text-slate-400 text-xs truncate">{selectedTrack.artist}</span>
                      <span className="text-slate-500 text-[10px]">{selectedTrack.genre} • {selectedTrack.year || 2024}</span>
                    </div>
                  </div>

                  {/* Harmonic Mix Analysis against active decks */}
                  <div className="p-2 bg-slate-900/80 border border-slate-800 rounded flex flex-col gap-1.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">HARMONIC COMPATIBILITY</span>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-purple-400 font-bold">DECK 1 ({deckACamelotKey}):</span>
                      <span className="font-semibold text-slate-200">
                        {evaluateHarmonicMix(deckACamelotKey, selectedTrack.camelotKey).description}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-blue-400 font-bold">DECK 2 ({deckBCamelotKey}):</span>
                      <span className="font-semibold text-slate-200">
                        {evaluateHarmonicMix(deckBCamelotKey, selectedTrack.camelotKey).description}
                      </span>
                    </div>
                  </div>

                  {/* Tempo / BPM delta */}
                  <div className="p-2 bg-slate-900/80 border border-slate-800 rounded flex flex-col gap-1 text-xs">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">TEMPO SPECIFICATIONS</span>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Track BPM:</span>
                      <span className="font-bold font-mono text-white">{selectedTrack.bpm.toFixed(1)} BPM</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Δ Deck 1 ({deckABpm.toFixed(1)}):</span>
                      <span className="font-mono text-purple-300">
                        {(((selectedTrack.bpm - deckABpm) / deckABpm) * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  <button type="button" id="btn-edit-track" className="dk-btn lz-edit" onClick={() => setEditingId(selectedTrack.id)}>EDIT BPM AND KEY</button>

                  {/* Star Rating & Color Tag */}
                  <div className="p-2 bg-slate-900/80 border border-slate-800 rounded flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">RATING:</span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          onClick={() => handleRateTrack(selectedTrack, star)}
                          className="p-0.5 text-amber-400 hover:scale-125 transition-transform cursor-pointer"
                        >
                          <Star className={`w-3.5 h-3.5 ${(selectedTrack.rating || 0) >= star ? 'fill-amber-400' : 'text-slate-600'}`} />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-col gap-1.5 mt-auto pt-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => handleLoadTrack('A', selectedTrack)}
                        className="py-1.5 rounded bg-purple-600 hover:bg-purple-500 text-slate-950 font-black text-xs transition-colors cursor-pointer text-center"
                      >
                        LOAD TO DECK 1
                      </button>
                      <button
                        onClick={() => handleLoadTrack('B', selectedTrack)}
                        className="py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-slate-950 font-black text-xs transition-colors cursor-pointer text-center"
                      >
                        LOAD TO DECK 2
                      </button>
                    </div>
                    <button
                      onClick={(e) => handleEnqueueTrack(selectedTrack, e)}
                      className="py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>ENQUEUE IN AUTOMIX</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 3. SERATO DJ BOTTOM STATUS BAR - Pinned & Never Clipped (shrink-0)        */}
      {/* ========================================================================= */}
      <div data-stems={stems.queue.length} className="lib-status flex items-center justify-between px-3 py-1.5 bg-[#090b10] border-t border-slate-800 text-[10px] text-slate-400 font-mono shrink-0 select-none">
          {stems.queue.length > 0 && <span className="lib-have">Preparing stems: {Math.round(stems.progress * 100)}%{stems.queue.length > 1 ? `, ${stems.queue.length - 1} more waiting` : ''}</span>}
        {/* Left: Total Tracks & Time */}
        <div className="flex items-center gap-2.5">
          <span className="font-bold text-slate-300">
            {filteredAndSortedTracks.length} TRACKS
          </span>
          <span className="text-slate-600">•</span>
          <span>
            {totalHours > 0 ? `${totalHours}h ` : ''}
            {totalMins}m PLAY TIME
          </span>
          {previewTrackId && (
            <>
              <span className="text-slate-600">•</span>
              <div className="flex items-center gap-1 text-cyan-400">
                <Volume2 className="w-3 h-3 animate-pulse" />
                <span>Auditioning Preview...</span>
                <button
                  onClick={() => {
                    audioEngine.stopPreviewTrack();
                    setPreviewTrackId(null);
                  }}
                  className="ml-1 text-rose-400 hover:underline cursor-pointer"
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
            <span className="text-slate-600">-</span>
            <span className="text-slate-400 truncate">{selectedTrack.artist}</span>
            <span className="text-cyan-400 font-bold">{selectedTrack.bpm.toFixed(1)} BPM</span>
            <span className="text-slate-500">[{selectedTrack.camelotKey}]</span>
          </div>
        )}

        {/* Right: Engine Status */}
        <div className="flex items-center gap-2">
          <span className="text-slate-500 hidden sm:inline">LAZZYDJ AUDIO ENGINE</span>
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span className="text-emerald-400 font-bold">READY</span>
        </div>
      </div>
      {tracks.filter((t) => t.id === editingId).map((track) => (
        <TrackEditor
          key={track.id}
          track={track}
          listening={previewTrackId === track.id}
          onListen={() => handleToggleAudition(track)}
          onSave={(next) => onUpdateTrack?.(next)}
          onAutomatic={async (t) => { await onReanalyzeTrack?.(t); }}
          onClose={() => {
            if (previewTrackId === track.id) { audioEngine.stopPreviewTrack(); setPreviewTrackId(null); }
            setEditingId(null);
          }}
        />
      ))}
    </div>
  );
};
