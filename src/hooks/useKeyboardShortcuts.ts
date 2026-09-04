import { useEffect, useCallback } from 'react';

export interface KeyboardShortcutHandlers {
  onTogglePlayPause?: () => void;
  onSkipNext?: () => void;
  onSelectMode?: (index: number) => void;
  onToggleCollapse?: () => void;
  onToggleMiniController?: () => void;
}

export interface UseKeyboardShortcutsOptions {
  enabled?: boolean;
  preventDefault?: boolean;
}

/**
 * Custom React hook for MiniController keyboard shortcuts.
 * 
 * Shortcuts:
 * - Space: Toggle Pause / Resume
 * - ArrowRight: Skip to next track
 * - Keys '1', '2', '3', '4': Select transition mode (1: Smooth, 2: Cut, 3: Mashup, 4: Echo)
 * 
 * Safely ignores key events originating from form inputs or editable areas.
 */
export function useKeyboardShortcuts(
  handlers: KeyboardShortcutHandlers,
  options: UseKeyboardShortcutsOptions = {}
) {
  const { enabled = true, preventDefault = true } = options;

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!enabled) return;

      // Ignore when user is actively typing in text fields
      const target = event.target as HTMLElement | null;
      if (target) {
        const tagName = target.tagName?.toLowerCase();
        const isEditable =
          target.isContentEditable ||
          tagName === 'input' ||
          tagName === 'textarea' ||
          tagName === 'select';
        if (isEditable) return;
      }

      // Space: Pause/Resume automix
      if (event.code === 'Space' || event.key === ' ') {
        if (handlers.onTogglePlayPause) {
          if (preventDefault) event.preventDefault();
          handlers.onTogglePlayPause();
        }
        return;
      }

      // ArrowRight: Skip next
      if (event.code === 'ArrowRight' || event.key === 'ArrowRight') {
        if (handlers.onSkipNext) {
          if (preventDefault) event.preventDefault();
          handlers.onSkipNext();
        }
        return;
      }

      // Numbers 1-4: Select transition mode
      if (['1', '2', '3', '4'].includes(event.key)) {
        const modeIndex = parseInt(event.key, 10) - 1; // 0-based
        if (handlers.onSelectMode) {
          if (preventDefault) event.preventDefault();
          handlers.onSelectMode(modeIndex);
        }
        return;
      }

      // 'm' or 'M' to toggle MiniController visibility or collapse
      if (event.key.toLowerCase() === 'm') {
        if (handlers.onToggleMiniController) {
          if (preventDefault) event.preventDefault();
          handlers.onToggleMiniController();
        } else if (handlers.onToggleCollapse) {
          if (preventDefault) event.preventDefault();
          handlers.onToggleCollapse();
        }
      }
    },
    [enabled, preventDefault, handlers]
  );

  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, handleKeyDown]);
}
