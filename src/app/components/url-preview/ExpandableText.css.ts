import { style } from '@vanilla-extract/css';
import { DefaultReset, color, config, toRem } from 'folds';

export const Text = style({
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
});

const fade = (height: string) => ({
  maskImage: `linear-gradient(to top, rgba(0, 0, 0, 0.15), #000 ${height})`,
});
/** The last two lines fade: the last one alone is often a word or two. */
export const Clipped = style(fade('2.8em'));
/** For a text of two lines, whose first has to stay readable. */
export const ClippedShort = style({
  ...fade('1.6em'),
  // A narrow card would wrap it to more.
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 2,
  overflow: 'hidden',
});

export const Toggle = style([
  DefaultReset,
  {
    alignSelf: 'flex-start',
    minHeight: toRem(24),
    cursor: 'pointer',
    color: color.SurfaceVariant.OnContainer,
    fontWeight: config.fontWeight.W600,
    selectors: {
      '&:hover, &:focus-visible': {
        textDecoration: 'underline',
      },
    },
  },
]);
