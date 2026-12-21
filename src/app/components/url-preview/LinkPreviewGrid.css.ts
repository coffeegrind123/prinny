import { style } from '@vanilla-extract/css';
import { DefaultReset, color, config, toRem } from 'folds';

export const Grid = style([
  DefaultReset,
  {
    display: 'grid',
    gap: config.space.S100,
    // The message box shrinks to its text, and the text here is often one short
    // link; a width of 100% would shrink the tiles with it.
    width: toRem(560),
    maxWidth: '100%',
    marginTop: config.space.S200,
  },
]);

export const Tile = style([
  DefaultReset,
  {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-end',
    minWidth: 0,
    // The size never depends on what loads into it, so a preview that arrives
    // late moves nothing in the conversation.
    aspectRatio: '16 / 10',
    padding: 0,
    border: 'none',
    borderRadius: config.radii.R400,
    overflow: 'hidden',
    cursor: 'pointer',
    textAlign: 'left',
    backgroundColor: color.SurfaceVariant.Container,
    color: color.SurfaceVariant.OnContainer,

    selectors: {
      '&:hover, &:focus-visible, &[aria-expanded=true]': {
        outline: `${config.borderWidth.B600} solid ${color.Primary.Main}`,
        outlineOffset: toRem(-2),
      },
    },
  },
]);

export const TileImage = style([
  DefaultReset,
  {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
]);

export const TileCenter = style([
  DefaultReset,
  {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
]);

export const TilePlay = style([
  DefaultReset,
  {
    display: 'flex',
    padding: config.space.S200,
    borderRadius: config.radii.Pill,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    color: 'white',
  },
]);

export const TileBadge = style([
  DefaultReset,
  {
    position: 'absolute',
    left: config.space.S100,
    top: config.space.S100,
    padding: `${toRem(1)} ${toRem(6)}`,
    borderRadius: config.radii.R400,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    color: 'white',
  },
]);

export const TileLabel = style([
  DefaultReset,
  {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    width: '100%',
    padding: config.space.S200,
  },
]);

export const TileLabelOnImage = style({
  paddingTop: config.space.S400,
  color: 'white',
  textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
  backgroundImage: 'linear-gradient(to bottom, transparent, rgba(0, 0, 0, 0.75))',
});

export const TileTitle = style({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 2,
  overflow: 'hidden',
  overflowWrap: 'anywhere',
});
