import { style } from '@vanilla-extract/css';
import { FocusOutline, DefaultReset, color, config, toRem } from 'folds';

export const ThemeGrid = style({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fill, minmax(${toRem(112)}, 1fr))`,
  gap: config.space.S200,
});

export const ThemeCard = style([
  DefaultReset,
  FocusOutline,
  {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-start',
    gap: config.space.S100,
    padding: toRem(6),
    borderRadius: config.radii.R400,
    cursor: 'pointer',
    textAlign: 'left',
    selectors: {
      '&:hover': { backgroundColor: color.SurfaceVariant.ContainerHover },
      '&[aria-checked=true]': { boxShadow: `inset 0 0 0 2px ${color.Primary.Main}` },
      '&:disabled': { opacity: config.opacity.Disabled, cursor: 'not-allowed' },
    },
  },
]);

/** The window in small: the frame, the page on it, and one accent mark. */
export const ThemeSwatch = style({
  display: 'grid',
  gridTemplateColumns: '40% 1fr',
  height: toRem(56),
  borderRadius: config.radii.R300,
  overflow: 'hidden',
  outline: `1px solid ${color.SurfaceVariant.ContainerLine}`,
  outlineOffset: -1,
});
export const ThemeSwatchPage = style({
  gridColumn: 2,
  display: 'flex',
  alignItems: 'flex-end',
  justifyContent: 'flex-end',
  padding: toRem(5),
});
export const ThemeSwatchAccent = style({
  width: toRem(14),
  height: toRem(6),
  borderRadius: config.radii.Pill,
});
