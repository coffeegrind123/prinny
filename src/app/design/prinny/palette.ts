import chroma from 'chroma-js';

/** What a theme gives the Prinny design to work from; the extra themes' palettes fit as they are. */
export type PrinnyPalette = {
  bg0: string;
  bg1: string;
  bg2?: string;
  accent: string;
  /** Text on the accent, when the theme names one. */
  onAccent?: string;
  green: string;
  orange?: string;
  yellow?: string;
  red: string;
  fg: string;
  light?: boolean;
};

/** The surfaces and inks every rule in the Prinny design is drawn with. */
export type PrinnyTokens = {
  /** Behind everything: the rail, the room list, the side panel. */
  canvas: string;
  /** The current page. */
  page: string;
  /** Set into the page: fields, cards, code. */
  inset: string;
  /** Selected or floating. */
  raised: string;
  ink: string;
  ink2: string;
  accent: string;
  onAccent: string;
  good: string;
  warn: string;
  bad: string;
  onGood: string;
  onWarn: string;
  onBad: string;
  link: string;
  /** The eight colours for names and avatars, `--mx-uc-1` to `--mx-uc-8`. */
  users: string[];
  /** `--prism-*`, by name. */
  code: Record<string, string>;
};

const BLACK = '#000000';
const WHITE = '#ffffff';
const NEAR_BLACK = '#111214';

/** WCAG AA for text is 4.5; the margin covers rounding to 8-bit colours. */
const READABLE = 4.7;
/** Main text is held to more than AA, because everything dimmer is mixed from it. */
const READABLE_INK = 7.5;

/** Classic's amber behind a message that mentions you (`MessageReplyHighlight`). */
export const MENTION_AMBER = '#eb9900';

/** How much of it is there while hovered, with a little to spare. */
const MENTION_WASH = 0.15;

/** A faint shadow lies over the last lines of a code block and costs them about half a point. */
const READABLE_CODE = 5.4;

const DARK_LINK = '#99c7ff';
const LIGHT_LINK = '#0067e6';

const USER_COLORS_ON_DARK = [
  '#80c8ff',
  '#ff99fc',
  '#66ffd1',
  '#ff80a4',
  '#ffa366',
  '#33fbff',
  '#9f99ff',
  '#bbff99',
];
const USER_COLORS_ON_LIGHT = [
  '#0079e6',
  '#990094',
  '#00996e',
  '#e60041',
  '#e65c00',
  '#009699',
  '#0800e6',
  '#4db300',
];

export const contrast = (a: string, b: string): number => chroma.contrast(a, b);

export const mix = (from: string, to: string, amount: number): string =>
  chroma.mix(from, to, amount, 'rgb').hex();

/** The more readable of near-black and white on a filled colour. */
const inkOn = (fill: string): string =>
  contrast(fill, NEAR_BLACK) > contrast(fill, WHITE) ? NEAR_BLACK : WHITE;

/**
 * Code colours, from ReactPrism.css. Those are fixed per light or dark, and
 * several do not read on every theme's inset.
 */
const CODE_ON_DARK: Record<string, string> = {
  comment: '#8292a2',
  punctuation: '#f8f8f2',
  property: '#f92672',
  boolean: '#ae81ff',
  selector: '#a6e22e',
  operator: '#f8f8f2',
  atrule: '#e6db74',
  keyword: '#66d9ef',
  regex: '#fd971f',
};
const CODE_ON_LIGHT: Record<string, string> = {
  comment: '#0f4777',
  punctuation: '#6d5050',
  property: '#9b1144',
  boolean: '#4816a3',
  selector: '#659604',
  operator: '#2a2a2a',
  atrule: '#7e6d00',
  keyword: '#00829f',
  regex: '#9b6426',
};

/** Push a text colour towards black or white until it reads on `background`. */
const readable = (text: string, background: string, end: string, wanted = READABLE): string => {
  let out = text;
  for (let amount = 0.04; contrast(out, background) < wanted && amount <= 1; amount += 0.04) {
    out = mix(text, end, amount);
  }
  return out;
};

/**
 * The same for a colour that means something. Only its HSL lightness moves:
 * mixing towards white would wash a red out to grey.
 */
const readableHue = (
  hue: string,
  background: string,
  light: boolean,
  wanted = READABLE,
): string => {
  const [h, s, start] = chroma(hue).hsl();
  const saturation = Math.max(0.6, s);
  const step = light ? -0.02 : 0.02;
  let out = hue;
  for (let l = start; contrast(out, background) < wanted && (light ? l > 0.02 : l < 0.98);) {
    l += step;
    out = chroma.hsl(Number.isNaN(h) ? 0 : h, saturation, l).hex();
  }
  return out;
};

export const derivePrinnyTokens = (palette: PrinnyPalette): PrinnyTokens => {
  const { bg0, bg1, bg2, fg } = palette;
  const light = !!palette.light;
  const end = light ? BLACK : WHITE;

  // Some palettes give one colour for the frame and the page, or for the page
  // and what is set into it. The design needs three steps, so it makes them.
  const page = bg0 === bg1 ? mix(bg1, fg, 0.07) : bg1;
  const inset = bg2 && bg2 !== page ? bg2 : mix(page, fg, 0.06);
  const raised = light ? mix(inset, WHITE, 0.6) : mix(inset, fg, 0.06);

  // Text has to read on the surface nearest to it in lightness, hovered.
  const worst = light ? mix(inset, fg, 0.06) : mix(raised, fg, 0.07);

  const ink = readable(fg, worst, end, READABLE_INK);
  const good = readableHue(palette.green, worst, light);
  const warn = readableHue(palette.orange ?? palette.yellow ?? palette.red, worst, light);
  const bad = readableHue(palette.red, worst, light);

  // Names sit on the page or on a mention, never on a menu.
  const behindNames = mix(page, MENTION_AMBER, MENTION_WASH);
  const users = light
    ? USER_COLORS_ON_LIGHT.map((c) => readableHue(c, behindNames, light))
    : USER_COLORS_ON_DARK.map((c) => readableHue(mix(c, page, 0.14), behindNames, light));

  return {
    canvas: bg0,
    page,
    inset,
    raised,
    ink,
    ink2: readable(mix(ink, page, 0.34), worst, end),
    accent: palette.accent,
    onAccent: palette.onAccent ?? inkOn(palette.accent),
    good,
    warn,
    bad,
    onGood: inkOn(good),
    onWarn: inkOn(warn),
    onBad: inkOn(bad),
    link: readable(light ? LIGHT_LINK : DARK_LINK, worst, end),
    users,
    code: Object.fromEntries(
      Object.entries(light ? CODE_ON_LIGHT : CODE_ON_DARK).map(([name, hue]) => [
        name,
        readableHue(hue, inset, light, READABLE_CODE),
      ]),
    ),
  };
};

/** A colour a room gives a name (its role tags), made readable where names appear. */
export const readableNameColor = (hue: string, palette: PrinnyPalette): string => {
  if (!chroma.valid(hue)) {
    return hue;
  }
  const { page } = derivePrinnyTokens(palette);
  return readableHue(chroma(hue).hex(), mix(page, MENTION_AMBER, MENTION_WASH), !!palette.light);
};

const surface = (container: string, tokens: PrinnyTokens) => ({
  Container: container,
  ContainerHover: mix(container, tokens.ink, 0.06),
  ContainerActive: mix(container, tokens.ink, 0.12),
  ContainerLine: mix(container, tokens.ink, 0.1),
  OnContainer: tokens.ink,
});

const status = (main: string, onMain: string, tokens: PrinnyTokens) => {
  const soft = mix(tokens.page, main, 0.15);
  const softActive = mix(tokens.page, main, 0.27);
  const light = chroma(tokens.page).luminance() > 0.4;
  return {
    Main: main,
    MainHover: mix(main, tokens.page, 0.08),
    MainActive: mix(main, tokens.page, 0.14),
    MainLine: mix(main, tokens.page, 0.2),
    OnMain: onMain,
    Container: soft,
    ContainerHover: mix(tokens.page, main, 0.21),
    ContainerActive: softActive,
    ContainerLine: mix(tokens.page, main, 0.32),
    OnContainer: readable(main, softActive, light ? BLACK : WHITE),
  };
};

/**
 * The tokens as folds' `color` contract, so every component that asks folds
 * for a role gets the design's surface for it.
 *
 *   Background → canvas    Surface → page    SurfaceVariant → inset
 *   Secondary  → raised    the rest → the theme's own accent and status colours
 */
export const prinnyColorData = (tokens: PrinnyTokens) => {
  const canvas = surface(tokens.canvas, tokens);
  const light = chroma(tokens.page).luminance() > 0.4;
  return {
    // Selected rows and tabs are raised, not merely darker.
    Background: { ...canvas, ContainerActive: tokens.raised },
    Surface: surface(tokens.page, tokens),
    SurfaceVariant: surface(tokens.inset, tokens),
    Primary: status(tokens.accent, tokens.onAccent, tokens),
    Secondary: {
      Main: tokens.ink,
      MainHover: mix(tokens.ink, tokens.page, 0.1),
      MainActive: mix(tokens.ink, tokens.page, 0.2),
      MainLine: mix(tokens.ink, tokens.page, 0.3),
      OnMain: tokens.page,
      ...surface(tokens.raised, tokens),
    },
    Success: status(tokens.good, tokens.onGood, tokens),
    Warning: status(tokens.warn, tokens.onWarn, tokens),
    Critical: status(tokens.bad, tokens.onBad, tokens),
    Other: {
      FocusRing: tokens.link,
      Shadow: light ? 'rgba(30, 34, 42, 0.14)' : 'rgba(0, 0, 0, 0.3)',
      Overlay: light ? 'rgba(30, 34, 42, 0.45)' : 'rgba(0, 0, 0, 0.55)',
    },
  };
};
