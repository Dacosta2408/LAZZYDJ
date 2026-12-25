// Every keyboard shortcut. The Settings window shows this list.
export const SHORTCUT_GROUPS: Array<{ title: string; keys: Array<[string, string]> }> = [
  { title: 'Deck 1', keys: [['Q', 'Play or pause'], ['W', 'Cue'], ['E', 'Sync']] },
  { title: 'Deck 2', keys: [['I', 'Play or pause'], ['O', 'Cue'], ['P', 'Sync']] },
  { title: 'Mixer', keys: [[',', 'Crossfader toward deck 1'], ['.', 'Crossfader toward deck 2'], ['/', 'Crossfader to centre'], ['-', 'Master volume down'], ['=', 'Master volume up']] },
  { title: 'Auto Mix', keys: [['Space', 'Pause or resume'], ['Right arrow', 'Mix to the next song'], ['1 2 3 4', 'Smooth, Cut, Mashup, Echo'], ['M', 'Show or hide the Auto Mix bar']] },
  { title: 'Library', keys: [['B', 'Sort by BPM (again to reverse)'], ['K', 'Sort by key'], ['T', 'Sort by title'], ['A', 'Sort by artist'], ['F', 'Show or hide Filter by'], ['R', 'Reset sorting and filters'], ['Ctrl + F', 'Search']] },
  { title: 'Screen', keys: [['F2', '2 decks'], ['F3', '4 decks'], ['F4', 'Auto Mix'], ['L', 'Full library'], ['F1', 'Show these shortcuts'], ['Esc', 'Close Settings']] },
];

/** True while a shortcut should be left alone: typing, a key combination, or a window is open */
export function shortcutBlocked(event: KeyboardEvent) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return true;
  const el = event.target as HTMLInputElement | null;
  const tag = el?.tagName?.toLowerCase();
  if (el?.isContentEditable || tag === 'textarea' || tag === 'select' || (tag === 'input' && el?.type !== 'checkbox')) return true;
  return !!document.querySelector('[aria-modal="true"]');
}
