import { useEffect, useState } from 'react';
import { isKeyHotkey } from '../../../utils/is-hotkey';

/** The index one step from `index` in a list of `count`, wrapping at both ends. */
export const stepAutocompleteIndex = (index: number, count: number, step: 1 | -1): number =>
  count === 0 ? 0 : (index + step + count) % count;

type UseAutocompleteNavigationOptions = {
  /** Number of suggestions; with none, every key is left to the editor (Enter sends the message). */
  count: number;
  /** The active suggestion goes back to the first whenever this changes (the query text). */
  resetKey: string;
  /** Called with the active index on Enter or Tab. */
  accept: (index: number) => void;
};

/**
 * The active suggestion of an autocomplete menu: Arrow Down and Arrow Up move it (wrapping),
 * Enter and Tab accept it. Focus stays in the editor, so typing keeps refining the query.
 *
 * The listener is on `window` in the capture phase to run before the editor's own keydown
 * handler, which would send the message on Enter and move the caret on the arrows. Modified keys
 * (shift+enter, mod+enter) and IME composition are left to the editor.
 */
export function useAutocompleteNavigation({
  count,
  resetKey,
  accept,
}: UseAutocompleteNavigationOptions): number {
  const [position, setPosition] = useState({ resetKey, index: 0 });
  const active =
    position.resetKey === resetKey ? Math.max(0, Math.min(position.index, count - 1)) : 0;

  useEffect(() => {
    const handleKeyDown = (evt: KeyboardEvent) => {
      if (count === 0 || evt.defaultPrevented) {
        return;
      }
      if (evt.isComposing || evt.keyCode === 229) {
        return;
      }
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !focused.isContentEditable) {
        return;
      }

      if (isKeyHotkey('arrowdown', evt) || isKeyHotkey('arrowup', evt)) {
        const index = stepAutocompleteIndex(active, count, isKeyHotkey('arrowdown', evt) ? 1 : -1);
        setPosition({ resetKey, index });
      } else if (isKeyHotkey('enter', evt) || isKeyHotkey('tab', evt)) {
        accept(active);
      } else {
        return;
      }
      evt.preventDefault();
      evt.stopPropagation();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [active, count, resetKey, accept]);

  return active;
}
