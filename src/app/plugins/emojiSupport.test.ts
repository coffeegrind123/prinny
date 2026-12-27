import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const TOFU = '\u{10FFFF}';
const FLAG = '🇫🇮';
const TWEMOJI = '"Inter Variable", Twemoji, sans-serif';
const SYSTEM = '"Inter Variable", Twemoji_DISABLED, sans-serif';

/** A page whose system font has no flags, as on Windows, and whose Twemoji has everything. */
const page = { family: TWEMOJI, twemojiLoaded: true, tofuWidth: 4, missing: '' };
const load = vi.fn(async () => {
  page.twemojiLoaded = true;
});

beforeEach(() => {
  Object.assign(page, { family: TWEMOJI, twemojiLoaded: true, tofuWidth: 4, missing: '' });
  load.mockClear();
  let drawnText = '';
  const ctx = {
    canvas: { width: 0, height: 0 },
    clearRect: () => undefined,
    fillText(text: string) {
      drawnText = text === page.missing ? TOFU : text;
    },
    getImageData: () => ({ data: Uint8ClampedArray.from([drawnText.codePointAt(0)! % 251]) }),
    font: '10px sans-serif',
    measureText(text: string) {
      if (text === TOFU) return { width: page.tofuWidth };
      const drawn = /\bTwemoji\b(?!_)/.test(ctx.font) && page.twemojiLoaded;
      return { width: text === FLAG && !drawn ? 8 : 16 };
    },
  };
  vi.stubGlobal('document', {
    body: {},
    createElement: () => ({ getContext: () => ctx }),
    fonts: { check: (font: string) => font.includes('_DISABLED') || page.twemojiLoaded, load },
  });
  vi.stubGlobal('window', {
    // Chromium leaves the shorthand empty when a longhand it cannot hold is set, as ours are.
    getComputedStyle: () => ({ font: '', fontSize: '16px', fontFamily: page.family }),
  });
  vi.resetModules();
});
afterEach(() => vi.unstubAllGlobals());

const flagsShown = async () => {
  const { getSupportedEmojiGroups } = await import('./emojiSupport');
  return getSupportedEmojiGroups()
    .flatMap((group) => group.emojis)
    .some((emoji) => emoji.unicode === FLAG);
};

describe('getSupportedEmojiGroups', () => {
  it('asks the font the app draws emoji in, not a default one', async () => {
    expect(await flagsShown()).toBe(true);
  });

  it('hides what the system font lacks when that is the one drawing', async () => {
    page.family = SYSTEM;
    expect(await flagsShown()).toBe(false);
  });

  it('hides nothing while the font is still loading, and asks for it', async () => {
    page.twemojiLoaded = false;
    expect(await flagsShown()).toBe(true);
    expect(load).toHaveBeenCalled();
  });

  it('finds a missing emoji by its picture when the empty box is as wide as an emoji', async () => {
    page.tofuWidth = 16;
    page.missing = '🫠';
    const { getSupportedEmojis } = await import('./emojiSupport');
    const shown = getSupportedEmojis().map((emoji) => emoji.unicode);
    expect(shown).not.toContain('🫠');
    expect(shown).toContain('😀');
    expect(shown).toContain(FLAG);
  });

  it('answers again when the emoji font is switched', async () => {
    expect(await flagsShown()).toBe(true);
    page.family = SYSTEM;
    expect(await flagsShown()).toBe(false);
  });
});
