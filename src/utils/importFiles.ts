// Turns picked or dropped files and folders into a list of songs to import.
export interface ImportItem {
  file: File;
  folder: string; // '' for loose files
}

export const TRACK_DRAG_TYPE = 'application/x-lazydj-track';

export const isAudioFile = (file: File) =>
  file.type.startsWith('audio/') || /\.(mp3|wav|flac|aac|ogg|m4a)$/i.test(file.name);

export function toImportItems(input: FileList | File[] | ImportItem[]): ImportItem[] {
  return Array.from(input as ArrayLike<File | ImportItem>).map((entry) =>
    entry instanceof File
      ? { file: entry, folder: (entry.webkitRelativePath || '').split('/').slice(0, -1).join(' / ') }
      : entry
  );
}

async function walk(entry: FileSystemEntry, folder: string, out: ImportItem[]) {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    out.push({ file, folder });
    return;
  }
  const path = folder ? `${folder} / ${entry.name}` : entry.name;
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // The browser hands back a folder's contents in batches
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    for (const child of batch) await walk(child, path, out);
  }
}

export async function itemsFromDrop(data: DataTransfer): Promise<ImportItem[]> {
  // Both lists must be read before the first await, or the browser empties them
  const entries = Array.from(data.items || []).map((i) => (i.kind === 'file' ? i.webkitGetAsEntry?.() : null));
  const loose = Array.from(data.files);
  if (!entries.some((e) => e?.isDirectory)) return toImportItems(loose);
  const out: ImportItem[] = [];
  for (const entry of entries) if (entry) await walk(entry, '', out);
  return out;
}
