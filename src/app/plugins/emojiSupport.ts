/**
 * Which emoji the platform can actually draw.
 *
 * `emojibase-data` is pinned at 17.0.0, so the picker knows every emoji through
 * Unicode 17 — while the fonts that have to draw them lag by a year or more.
 * Segoe UI Emoji and Noto Color Emoji both trail the standard, so the newest
 * entries come out as tofu: an empty box offered as if it were a usable emoji,
 * which is then sent to people who see a box too.
 *
 * It is a small set — 8 emoji from Unicode 16 and 8 from Unicode 17, 16 of
 * 1949 — which is exactly why this is a filter and not a bundled emoji font.
 * Shipping one would be several hundred kilobytes and a changed appearance for
 * all 1949 to rescue 16.
 *
 * Testing what the font can draw, rather than filtering on a Unicode version,
 * means this needs no extra data and no maintenance: the same check hides
 * Unicode 15 emoji on an old Android that lacks them, and stops hiding
 * anything the moment the platform's font is updated.
 */

import { emojiGroups, emojis, IEmoji, IEmojiGroup } from './emoji';

/**
 * A codepoint permanently unassigned by Unicode, so no font will ever have a
 * glyph for it. Whatever the platform draws here IS its tofu.
 */
const TOFU = '\u{10FFFF}';
/**
 * Unicode 6.0, present everywhere colour emoji exist at all. Gives the width of
 * an emoji the font really does have, to measure candidates against.
 */
const KNOWN_GOOD = '\u{1F600}';

/** Comparisons are of font metrics, so a hair of slack rather than equality. */
const EPSILON = 0.5;

/** What one font can draw. */
type FontSupport = {
  font: string;
  measure: (text: string) => number;
  /** The text as pixels. */
  draw: (text: string) => Uint8ClampedArray;
  tofuWidth: number;
  tofuPixels: Uint8ClampedArray;
  goodWidth: number;
  cache: Map<string, boolean>;
  groups?: IEmojiGroup[];
  emojis?: IEmoji[];
};
/** The side of the square an emoji is drawn into to be looked at. */
const SAMPLE_SIZE = 24;

let current: FontSupport | undefined;

/**
 * The font the app draws emoji in. Not the computed `font` shorthand: it is empty
 * whenever a longhand it cannot hold is set, and canvas then measures its own
 * default, which on Windows has no flags although Twemoji does.
 */
const emojiFont = (): string => {
  const { fontSize, fontFamily } = window.getComputedStyle(document.body);
  return `${fontSize || '16px'} ${fontFamily || 'sans-serif'}`;
};

/** False until the emoji webfont, when one is used, is there to be measured. */
const isFontReady = (font: string): boolean => document.fonts?.check(font, KNOWN_GOOD) ?? true;

/**
 * The support of the font in use, or undefined when it cannot be told yet: there
 * is no canvas, or the font is still loading. The font changes with the Twitter
 * Emoji setting, so the answer is kept per font.
 */
const fontSupport = (): FontSupport | undefined => {
  if (typeof document === 'undefined') {
    return undefined;
  }
  const font = emojiFont();
  if (current?.font === font) {
    return current;
  }
  if (!isFontReady(font)) {
    document.fonts.load(font, KNOWN_GOOD).catch(() => undefined);
    return undefined;
  }
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return undefined;
  }
  // Sized before the font is set: a resize resets it.
  ctx.canvas.width = SAMPLE_SIZE;
  ctx.canvas.height = SAMPLE_SIZE;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  const measure = (text: string) => ctx.measureText(text).width;
  const draw = (text: string) => {
    ctx.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    ctx.fillText(text, 0, SAMPLE_SIZE / 2);
    return ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  };
  current = {
    font,
    measure,
    draw,
    tofuPixels: draw(TOFU),
    tofuWidth: measure(TOFU),
    goodWidth: measure(KNOWN_GOOD),
    cache: new Map(),
  };
  return current;
};

const samePixels = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean =>
  a.every((value, i) => value === b[i]);

/**
 * True when the platform has a glyph for this emoji.
 *
 * Width is the signal. A missing single codepoint falls back to tofu and takes
 * tofu's advance; a sequence the font does not know decomposes into its parts
 * and comes out roughly a multiple of one emoji wide. Both differ from the
 * width of an emoji the font actually has, which is what `KNOWN_GOOD` supplies.
 *
 * Twemoji's tofu is as wide as its emoji, so there the drawn pixels decide.
 *
 * Fails open: without a canvas every emoji is reported supported.
 */
export function isEmojiSupported(unicode: string): boolean {
  const support = fontSupport();
  if (!support) {
    return true;
  }
  const { measure, draw, tofuWidth, tofuPixels, goodWidth, cache } = support;
  const cached = cache.get(unicode);
  if (cached !== undefined) {
    return cached;
  }

  const width = measure(unicode);
  const supported =
    Math.abs(width - goodWidth) <= EPSILON &&
    (Math.abs(width - tofuWidth) > EPSILON || !samePixels(draw(unicode), tofuPixels));

  cache.set(unicode, supported);
  return supported;
}

/**
 * The emoji groups with the unsupported entries removed, computed once per font.
 *
 * The filter itself is one `measureText` per emoji against a cache, which is
 * cheap per call and decidedly not cheap 1949 times — and the emoji picker used
 * to redo it on every mount, because the filtering lived in a `useMemo` that
 * belonged to a component the board creates fresh each time it opens. Nothing
 * about the answer is per-board, so it is computed here and kept.
 */
export function getSupportedEmojiGroups(): IEmojiGroup[] {
  const support = fontSupport();
  if (!support) {
    return emojiGroups;
  }
  support.groups ??= emojiGroups
    .map((group) => ({
      ...group,
      emojis: group.emojis.filter((emoji) => isEmojiSupported(emoji.unicode)),
    }))
    .filter((group) => group.emojis.length > 0);
  return support.groups;
}

/** The same filter applied to the flat list the search index is built from. */
export function getSupportedEmojis(): IEmoji[] {
  const support = fontSupport();
  if (!support) {
    return emojis;
  }
  support.emojis ??= emojis.filter((emoji) => isEmojiSupported(emoji.unicode));
  return support.emojis;
}

/**
 * Pay for the measurement before anyone is waiting on it.
 *
 * Measured in a headless Chromium with no colour emoji font installed, the
 * 1949 `measureText` calls take ~1.5s — the pathological case, since every
 * lookup walks the whole fallback chain before giving up, but the case a fresh
 * container hits and a good upper bound. With a font present it is far less.
 * Either way it is work with a known answer, so it happens in idle slices well
 * before the first picker opens rather than inside the click that opens it.
 *
 * Chunked against the idle deadline: a single 1.5s block during "idle" is still
 * a 1.5s block, and would land as a dropped frame in whatever the user was
 * doing instead.
 */
const WARM_CHUNK = 100;

export function warmEmojiSupport(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const idle: (cb: () => void) => void =
    'requestIdleCallback' in window
      ? (cb) => window.requestIdleCallback(() => cb(), { timeout: 2000 })
      : (cb) => window.setTimeout(cb, 0);

  let index = 0;
  const step = () => {
    const end = Math.min(index + WARM_CHUNK, emojis.length);
    for (; index < end; index += 1) isEmojiSupported(emojis[index].unicode);
    if (index < emojis.length) {
      idle(step);
      return;
    }
    getSupportedEmojiGroups();
    getSupportedEmojis();
  };

  // A webfont is only fetched once a page uses it, so `fonts.ready` alone would
  // measure the font that stands in for it.
  const start = () => idle(step);
  (document.fonts?.load(emojiFont(), KNOWN_GOOD) ?? Promise.resolve()).then(start, start);
}
