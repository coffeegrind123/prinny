import { atom } from 'jotai';
import { CallEmbed } from '../plugins/call';

const baseCallEmbedAtom = atom<CallEmbed | undefined>(undefined);

export const callEmbedAtom = atom<CallEmbed | undefined, [CallEmbed | undefined], void>(
  (get) => get(baseCallEmbedAtom),
  (get, set, callEmbed) => {
    const prevCallEmbed = get(baseCallEmbedAtom);
    if (callEmbed === prevCallEmbed) return;

    if (prevCallEmbed) {
      prevCallEmbed.dispose();
    }

    set(baseCallEmbedAtom, callEmbed);
  },
);

export const callChatAtom = atom<boolean>(false);

/** True while the user has been inactive in the call view, so the call UI can fade out. */
export const callIdleAtom = atom<boolean>(false);

/** True while the window is fullscreen on the call view (the whole document, not a tile). */
export const callDocumentFullscreenAtom = atom<boolean>(false);

/** True while the call view fills the app window without the window itself going fullscreen. */
export const callWindowedFullscreenAtom = atom<boolean>(false);

/**
 * True while the call view is fullscreened in either mode, so the app chrome (sidebars, top bar)
 * can hide.
 */
export const callFullscreenAtom = atom<boolean>(
  (get) => get(callDocumentFullscreenAtom) || get(callWindowedFullscreenAtom),
);
