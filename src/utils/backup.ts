// Backup file: crates, ratings, colours and cue points. The music files are not inside.
import { Playlist, Track } from '../types';
import { loadCues, saveCues } from './cueStore';
import { addSetList, loadSetLists, storeSetLists } from './setLists';

const songKey = (s: { title: string; artist: string; duration: number }) =>
  `${s.artist}|${s.title}|${Math.round(s.duration)}`.toLowerCase();

export function makeBackup(playlists: Playlist[], tracks: Track[]) {
  return {
    app: 'LazzyDJ',
    version: 4,
    exportedAt: new Date().toISOString(),
    crates: playlists
      .filter((p) => p.isCustom)
      .map(({ name, parentId, color, iconType, smartCriteria, tracks: songs }) => ({
        name, color, iconType, smartCriteria,
        folder: playlists.find((p) => p.id === parentId)?.name,
        // A folder's songs belong to the crates inside it
        songs: iconType === 'folder' ? [] : songs.map(songKey),
      })),
    setLists: loadSetLists().map((list) => ({
      name: list.name,
      songs: list.trackIds.map((id) => tracks.find((t) => t.id === id)).filter((t): t is Track => !!t).map(songKey),
    })),
    songs: tracks.map((t) => {
      const cues = loadCues(t.id);
      return {
        song: songKey(t),
        rating: t.rating,
        colorTag: t.colorTag,
        comment: t.comment,
        bpm: t.bpmLocked ? t.bpm : undefined,
        key: t.keyLocked ? [t.key, t.camelotKey] : undefined,
        cue: cues.cuePoint,
        hot: cues.hotCues.map((c) => c?.time ?? null),
      };
    }),
  };
}

export type Backup = ReturnType<typeof makeBackup>;

/** Puts a backup back onto the songs that are in the library now */
export function readBackup(backup: Backup, playlists: Playlist[], tracks: Track[]) {
  if (!Array.isArray(backup?.crates) || !Array.isArray(backup?.songs)) throw new Error('Not a LazzyDJ backup');
  const byKey = new Map(tracks.map((t) => [songKey(t), t]));
  const changed: Track[] = [];
  let found = 0;
  let missing = 0;

  for (const saved of backup.songs) {
    const track = byKey.get(saved.song);
    if (!track) { missing++; continue; }
    found++;
    if (saved.cue || saved.hot?.some((time) => time !== null)) saveCues(track.id, { cue: saved.cue, hot: saved.hot });
    if (saved.rating || saved.colorTag || saved.comment || saved.bpm || saved.key) {
      changed.push({
        ...track,
        rating: saved.rating ?? track.rating,
        colorTag: saved.colorTag ?? track.colorTag,
        comment: saved.comment ?? track.comment,
        ...(saved.bpm ? { bpm: saved.bpm, bpmLocked: true } : {}),
        ...(saved.key ? { key: saved.key[0], camelotKey: saved.key[1], keyLocked: true } : {}),
      });
    }
  }

  let sets = loadSetLists();
  for (const list of backup.setLists || []) {
    const ids = list.songs.map((key) => byKey.get(key)?.id).filter((id): id is string => !!id);
    if (ids.length) sets = addSetList(sets, list.name, ids);
  }
  storeSetLists(sets);

  const merged = [...playlists];
  let crates = 0;
  backup.crates.forEach((crate, i) => {
    const songs = crate.songs.map((key) => byKey.get(key)).filter((t): t is Track => !!t);
    const at = merged.findIndex((p) => p.isCustom && p.name === crate.name);
    crates++;
    if (at >= 0) {
      const have = new Set(merged[at].tracks.map((t) => t.id));
      merged[at] = { ...merged[at], tracks: [...merged[at].tracks, ...songs.filter((t) => !have.has(t.id))] };
    } else {
      const { name, color, iconType, smartCriteria } = crate;
      merged.push({ id: `pl-import-${Date.now()}-${i}`, name, color, iconType, smartCriteria, isCustom: true, tracks: songs });
    }
  });

  // Put crates back inside their folders
  for (const crate of backup.crates) {
    if (!crate.folder) continue;
    const folder = merged.find((p) => p.iconType === 'folder' && p.name === crate.folder);
    const at = merged.findIndex((p) => p.isCustom && p.name === crate.name && p !== folder);
    if (folder && at >= 0) merged[at] = { ...merged[at], parentId: folder.id };
  }

  return { playlists: merged, changed, crates, found, missing };
}
