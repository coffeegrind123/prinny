import chroma, { contrast } from 'chroma-js';
import { ThemeKind } from '../hooks/useTheme';

/** WCAG AA for text. */
const MIN_CONTRAST = 4.5;
/** The surface of each kind of theme that text on it stands out from least. */
const GROUND: Record<ThemeKind, string> = {
  [ThemeKind.Dark]: '#333333',
  [ThemeKind.Light]: '#dedede',
};

/**
 * The colour, moved in lightness only as far as it takes to be read on the theme. `ground` is for
 * a theme whose surfaces are lighter than the built-in dark one's.
 */
export const accessibleColor = (
  themeKind: ThemeKind,
  color: string,
  ground = GROUND[themeKind],
): string => {
  if (!chroma.valid(color)) return color;

  const step = themeKind === ThemeKind.Dark ? 1 : -1;
  let readable = chroma(color);
  // Measured, not a fixed lightness: a saturated blue or purple of the same lightness does not
  // fit in sRGB and comes out darker.
  for (
    let lightness = readable.lab()[0];
    contrast(readable, ground) < MIN_CONTRAST && lightness >= 0 && lightness <= 100;
    lightness += step
  ) {
    readable = chroma(color).set('lab.l', lightness);
  }
  return readable.hex();
};
