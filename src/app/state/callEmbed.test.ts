import { createStore } from 'jotai';
import { describe, expect, it } from 'vitest';
import {
  callDocumentFullscreenAtom,
  callFullscreenAtom,
  callWindowedFullscreenAtom,
} from './callEmbed';

describe('callFullscreenAtom', () => {
  it('is set while either fullscreen mode is on', () => {
    const store = createStore();
    expect(store.get(callFullscreenAtom)).toBe(false);

    store.set(callWindowedFullscreenAtom, true);
    expect(store.get(callFullscreenAtom)).toBe(true);

    store.set(callWindowedFullscreenAtom, false);
    store.set(callDocumentFullscreenAtom, true);
    expect(store.get(callFullscreenAtom)).toBe(true);

    store.set(callDocumentFullscreenAtom, false);
    expect(store.get(callFullscreenAtom)).toBe(false);
  });
});
