// Auto Mix set lists: a named running order that can be played again later
export interface SetList {
  id: string;
  name: string;
  trackIds: string[];
  created: string;
}

const STORE = 'lazzydj.setlists';

export function loadSetLists(): SetList[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '[]');
    return Array.isArray(saved) ? saved.filter((s) => s && typeof s.name === 'string' && Array.isArray(s.trackIds)) : [];
  } catch {
    return [];
  }
}

export function storeSetLists(lists: SetList[]) {
  localStorage.setItem(STORE, JSON.stringify(lists));
}

/** Adds a set list; one with the same name is replaced */
export function addSetList(lists: SetList[], name: string, trackIds: string[]): SetList[] {
  const clean = name.trim();
  const old = lists.find((s) => s.name.toLowerCase() === clean.toLowerCase());
  const entry = { id: old?.id ?? `set-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: clean, trackIds, created: new Date().toISOString() };
  return [entry, ...lists.filter((s) => s !== old)];
}
