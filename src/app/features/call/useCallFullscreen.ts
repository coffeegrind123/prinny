import { useCallback, useEffect } from 'react';
import { useAtom } from 'jotai';
import { callFullscreenAtom } from '../../state/callEmbed';

// Only the whole document in fullscreen is the call's: a video player in fullscreen is not.
const isOurs = (): boolean => document.fullscreenElement === document.documentElement;

/**
 * Fullscreens the call view: the whole document goes fullscreen, and while it is, the app layout
 * leaves only the call view on screen (`callFullscreenAtom`). Not the call element itself:
 * popouts, tooltips and modals are portaled to the body and would not show. Unmounting (the call
 * ended or its view closed) leaves fullscreen; it used to leave the window fullscreen with the
 * app behind it.
 */
export function useCallFullscreen(): [fullscreen: boolean, toggle: () => void] {
  const [fullscreen, setFullscreen] = useAtom(callFullscreenAtom);

  useEffect(() => {
    const onChange = () => setFullscreen(isOurs());
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      setFullscreen(false);
      if (isOurs()) {
        document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [setFullscreen]);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
      return;
    }
    document.documentElement.requestFullscreen().catch(() => undefined);
  }, []);

  return [fullscreen, toggle];
}
