import { style } from '@vanilla-extract/css';
import { DefaultReset, color, config, toRem } from 'folds';

export const Grid = style([
  DefaultReset,
  {
    display: 'grid',
    gap: config.space.S100,
    // The message box shrinks to its content, so a width of 100% would have nothing to fill.
    width: toRem(560),
    maxWidth: '100%',
  },
]);

export const MoreTile = style([
  DefaultReset,
  {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    aspectRatio: '1 / 1',
    padding: 0,
    border: 'none',
    borderRadius: config.radii.R400,
    cursor: 'pointer',
    backgroundColor: color.SurfaceVariant.Container,
    color: color.SurfaceVariant.OnContainer,

    selectors: {
      '&:hover': { backgroundColor: color.SurfaceVariant.ContainerHover },
    },
  },
]);
