import { useCallback, useEffect } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import {
  callDocumentFullscreenAtom,
  callFullscreenAtom,
  callWindowedFullscreenAtom,
} from '../../state/callEmbed';
import { settingsAtom } from '../../state/settings';
import { useSetting } from '../../state/hooks/settings';

// Only the whole document in fullscreen is the call's: a video player in fullscreen is not.
const isOurs = (): boolean => document.fullscreenElement === document.documentElement;

export type CallFullscreen = {
  /** The app layout leaves only the call view on screen, in either mode. */
  active: boolean;
  /** Whether Full Screen fills the app window instead of the whole screen; a setting, so it stays. */
  windowed: boolean;
  /** Leaves fullscreen when active in either mode, enters the chosen mode otherwise. */
  toggle: () => void;
  /** Chooses the mode and applies it at once: windowed enters it, the whole screen leaves it. */
  toggleWindowed: () => void;
};

/**
 * Fullscreens the call view in one of two modes: the whole document goes fullscreen, or (windowed)
 * only the app layout does, so the call view fills the app window. In both the layout leaves only
 * the call view on screen (`callFullscreenAtom`). Not the call element itself: popouts, tooltips
 * and modals are portaled to the body and would not show. Unmounting (the call ended or its view
 * closed) leaves fullscreen; it used to leave the window fullscreen with the app behind it. The
 * chosen mode stays for next time.
 */
export function useCallFullscreen(): CallFullscreen {
  const active = useAtomValue(callFullscreenAtom);
  const [documentFullscreen, setDocumentFullscreen] = useAtom(callDocumentFullscreenAtom);
  const [windowedFullscreen, setWindowedFullscreen] = useAtom(callWindowedFullscreenAtom);
  const [windowed, setWindowed] = useSetting(settingsAtom, 'callWindowedFullscreen');

  useEffect(() => {
    setDocumentFullscreen(isOurs());
    const onChange = () => setDocumentFullscreen(isOurs());
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      setDocumentFullscreen(false);
      setWindowedFullscreen(false);
      if (isOurs()) {
        document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [setDocumentFullscreen, setWindowedFullscreen]);

  const toggle = useCallback(() => {
    if (documentFullscreen) {
      document.exitFullscreen().catch(() => undefined);
    } else if (windowedFullscreen) {
      setWindowedFullscreen(false);
    } else if (windowed) {
      setWindowedFullscreen(true);
    } else {
      document.documentElement.requestFullscreen().catch(() => undefined);
    }
  }, [documentFullscreen, windowedFullscreen, windowed, setWindowedFullscreen]);

  const toggleWindowed = useCallback(() => {
    setWindowed(!windowed);
    setWindowedFullscreen(!windowed);
    if (!windowed && documentFullscreen) {
      document.exitFullscreen().catch(() => undefined);
    }
  }, [windowed, documentFullscreen, setWindowed, setWindowedFullscreen]);

  return { active, windowed, toggle, toggleWindowed };
}
