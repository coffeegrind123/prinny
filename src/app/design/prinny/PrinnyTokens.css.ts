import { assignVars, createThemeContract, globalStyle } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';
import { MOBILE_MEDIA, PRINNY, prinnyThemeClass } from '../scope';
import { derivePrinnyTokens, mix, prinnyColorData } from './palette';
import { prinnyPalettes } from './themes';

/**
 * What the Prinny design adds to folds' `color` and `config` contracts.
 * Classic never assigns these: every rule that reads one is scoped under
 * `PRINNY`.
 *
 * Four surfaces, each one step up from the last:
 *
 *   canvas    rail, room list, side panel
 *     └ page      the current page
 *         └ inset     fields, cards, code: set into the page
 *   raised    selected rows, menus: lifted off whatever they are on
 */
export const design = createThemeContract({
  Surface: { Canvas: '', Page: '', Inset: '', Raised: '' },
  Ink: { Main: '', Dim: '' },
  Shade: {
    /** What can be pressed: a 1px edge in the control's own text colour. */
    Edge: '',
    /** Menus, dialogs: a line around them plus one soft shadow. */
    Float: '',
  },
  Tint: {
    Hover: '',
    Press: '',
    Line: '',
    /** A message that mentions you. */
    Mention: '',
    MessageHover: '',
  },
  Radius: { Small: '', Medium: '', Large: '', Bubble: '', Touch: '' },
  Space: { Page: '' },
});

export const FAST = '130ms cubic-bezier(0.2, 0.8, 0.2, 1)';

/** One pixel size per step, desktop then phone. */
const TYPE = {
  meta: [12, 12],
  small: [13, 13],
  body: [15, 16],
  h3: [17, 17],
  h2: [22, 22],
  h1: [28, 28],
} as const;
type TypeStep = keyof typeof TYPE;

/** folds' text sizes on the design's six steps. */
const TEXT_SIZES: Record<string, TypeStep> = {
  D400: 'h1',
  H1: 'h1',
  H2: 'h2',
  H3: 'h3',
  H4: 'h3',
  H5: 'h3',
  H6: 'body',
  T500: 'h3',
  T400: 'body',
  T300: 'body',
  T200: 'small',
  B500: 'body',
  B400: 'body',
  B300: 'small',
  L400: 'meta',
  O400: 'small',
  C400: 'meta',
};

const LINE_HEIGHT: Record<TypeStep, number> = {
  meta: 18,
  small: 19,
  body: 22,
  h3: 22,
  h2: 29,
  h1: 36,
};

/** index.css scales the root font on phones, so a phone size is divided by it. */
const PHONE_ROOT_SCALE = 1.15;

const typeVars = (phone: boolean): Record<string, string> => {
  const px = (value: number) => toRem(phone ? value / PHONE_ROOT_SCALE : value);
  const sizes = config.fontSize as Record<string, string>;
  const heights = config.lineHeight as Record<string, string>;
  return Object.fromEntries(
    Object.entries(TEXT_SIZES).flatMap(([name, step]) => [
      [sizes[name], px(TYPE[step][phone ? 1 : 0])],
      [heights[name], px(LINE_HEIGHT[step])],
    ]),
  );
};

globalStyle(PRINNY, {
  vars: {
    ...assignVars(design.Radius, {
      Small: toRem(6),
      Medium: toRem(8),
      Large: toRem(12),
      Bubble: toRem(18),
      Touch: toRem(16),
    }),
    ...assignVars(design.Space, { Page: toRem(18) }),
    ...assignVars(config.radii, {
      R0: '0',
      R300: toRem(6),
      R400: toRem(8),
      R500: toRem(12),
      Round: '50%',
      Pill: '9999px',
    }),
    ...typeVars(false),
    [config.letterSpacing.H1]: '-0.012em',
    [config.letterSpacing.H2]: '-0.012em',
    [config.letterSpacing.H3]: '-0.012em',
    [config.letterSpacing.H4]: '-0.012em',
    [config.opacity.P300]: '0.8',
    [config.opacity.Placeholder]: '0.75',
  },
  '@media': {
    [MOBILE_MEDIA]: {
      vars: {
        ...typeVars(true),
        [design.Space.Page]: toRem(12),
      },
    },
  },
});

Object.entries(prinnyPalettes).forEach(([themeId, palette]) => {
  const tokens = derivePrinnyTokens(palette);
  const { canvas, page, inset, raised, ink, ink2, accent, link, users, code } = tokens;
  const shade = palette.light ? '30, 34, 42' : '0, 0, 0';
  const tint = (amount: number) =>
    `color-mix(in srgb, ${ink} ${Math.round(amount * 100)}%, transparent)`;

  globalStyle(`${PRINNY}.${prinnyThemeClass(themeId)}`, {
    vars: {
      ...assignVars(color, prinnyColorData(tokens)),
      ...assignVars(design.Surface, { Canvas: canvas, Page: page, Inset: inset, Raised: raised }),
      ...assignVars(design.Ink, { Main: ink, Dim: ink2 }),
      ...assignVars(design.Shade, {
        Edge: 'inset 0 0 0 1px color-mix(in srgb, currentColor 20%, transparent)',
        Float: `0 0 0 1px ${tint(0.12)}, 0 16px 40px -10px rgba(${shade}, 0.45)`,
      }),
      ...assignVars(design.Tint, {
        Hover: tint(0.06),
        Press: tint(0.12),
        Line: tint(0.12),
        Mention: mix(page, accent, palette.light ? 0.09 : 0.17),
        MessageHover: mix(page, ink, 0.035),
      }),
      '--tc-link': link,
      ...Object.fromEntries(
        Object.entries(code).map(([name, value]) => [`--prism-${name}`, value]),
      ),
      ...Object.fromEntries(users.map((user, i) => [`--mx-uc-${i + 1}`, user])),
    },
  });
});
