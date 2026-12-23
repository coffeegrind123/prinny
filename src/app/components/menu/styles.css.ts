import { style, styleVariants } from '@vanilla-extract/css';
import { color } from 'folds';

// It takes focus when it opens, only so that the keyboard and a screen reader start inside it.
export const Overlay = style({
  selectors: { '&:focus, &:focus-visible': { outline: 'none' } },
});

const VARIANTS = [
  'Background',
  'Surface',
  'SurfaceVariant',
  'Primary',
  'Secondary',
  'Success',
  'Warning',
  'Critical',
] as const;

/** The picked row, as folds draws `aria-pressed`. */
export const Item = styleVariants(
  Object.fromEntries(VARIANTS.map((v) => [v, v])) as { [V in (typeof VARIANTS)[number]]: V },
  (variant) => ({
    selectors: { '&[data-picked=true]': { backgroundColor: color[variant].ContainerActive } },
  }),
);
