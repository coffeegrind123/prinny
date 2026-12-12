import { useEffect, useRef, useState } from 'react';
import { isTauri } from '../utils/desktop-notifications';

/**
 * Calls `onChange` with whether the app window has focus, whenever that changes; returns the
 * unsubscribe.
 *
 * `document.hasFocus()` alone is not trustworthy inside a Tauri WebView: focus
 * can sit on the native window while the document reports otherwise, which
 * makes an OS toast fire while the user is looking straight at the app. Tauri
 * exposes the real window state, so use that when it is available and keep the
 * DOM events as the web fallback.
 */
const subscribeWindowFocus = (onChange: (focused: boolean) => void): (() => void) => {
  const onFocus = () => onChange(true);
  const onBlur = () => onChange(false);
  const onVisibility = () => {
    // A hidden document is never "focused" for notification purposes, even
    // if the OS still considers the window active.
    onChange(document.visibilityState === 'hidden' ? false : document.hasFocus());
  };

  window.addEventListener('focus', onFocus);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibility);

  let unlisten: (() => void) | undefined;
  let cancelled = false;

  if (isTauri()) {
    (async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const win = getCurrentWindow();
        // Seed from the real window state; the DOM may disagree at startup.
        const initial = await win.isFocused();
        if (!cancelled) onChange(initial);
        const stop = await win.onFocusChanged(({ payload }) => onChange(payload));
        if (cancelled) stop();
        else unlisten = stop;
      } catch {
        // Fall back to the DOM listeners above.
      }
    })();
  }

  return () => {
    cancelled = true;
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisibility);
    unlisten?.();
  };
};

const initialFocus = (): boolean => typeof document === 'undefined' || document.hasFocus();

/**
 * Whether the app window currently has focus, as a ref so event handlers read
 * a live value without re-subscribing.
 */
export function useWindowFocusedRef(): React.MutableRefObject<boolean> {
  const focusedRef = useRef<boolean>(initialFocus());

  useEffect(
    () =>
      subscribeWindowFocus((focused) => {
        focusedRef.current = focused;
      }),
    [],
  );

  return focusedRef;
}

/** Whether the app window currently has focus, re-rendering when it changes. */
export function useWindowFocused(): boolean {
  const [focused, setFocused] = useState(initialFocus);

  useEffect(() => subscribeWindowFocus(setFocused), []);

  return focused;
}
