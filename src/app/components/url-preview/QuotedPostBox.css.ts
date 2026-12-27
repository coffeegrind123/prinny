import { style } from '@vanilla-extract/css';
import { DefaultReset, color, config, toRem } from 'folds';

/*
 *   ┃ ❝ Name @handle              ┌──────┐
 *   ┃ Quoted text, two lines…     │  ▶   │
 *   ┃ Show more                   └────+3┘
 */
const THUMB = toRem(64);

export const Box = style([
  DefaultReset,
  {
    display: 'flex',
    flexDirection: 'column',
    gap: config.space.S200,
    minWidth: 0,
    padding: `${config.space.S200} ${config.space.S200} ${config.space.S200} ${config.space.S300}`,
    borderLeft: '3px solid color-mix(in srgb, currentColor 40%, transparent)',
    borderRadius: config.radii.R300,
    backgroundColor: color.SurfaceVariant.ContainerHover,
  },
]);

export const Summary = style([
  DefaultReset,
  { display: 'flex', alignItems: 'flex-start', gap: config.space.S300 },
]);

export const Words = style([
  DefaultReset,
  { display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0 },
]);

export const Author = style([
  DefaultReset,
  { display: 'flex', alignItems: 'center', gap: config.space.S100, minWidth: 0 },
]);

export const Thumb = style([
  DefaultReset,
  {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: THUMB,
    height: THUMB,
    overflow: 'hidden',
    cursor: 'pointer',
    borderRadius: config.radii.R300,
    backgroundColor: color.SurfaceVariant.Container,
    selectors: {
      '&:hover, &:focus-visible': {
        outline: `2px solid ${color.Primary.Main}`,
        outlineOffset: '-2px',
      },
    },
  },
]);

/** A tile of the opened quote's grid. */
export const Tile = style({
  width: '100%',
  height: 'auto',
  aspectRatio: '16 / 10',
});

export const Grid = style([
  DefaultReset,
  { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: config.space.S100 },
]);

export const Image = style([
  DefaultReset,
  { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' },
]);

const onImage = { color: 'white', backgroundColor: 'rgba(0, 0, 0, 0.7)' } as const;

export const Play = style([
  DefaultReset,
  {
    ...onImage,
    position: 'relative',
    display: 'flex',
    padding: config.space.S100,
    borderRadius: config.radii.Pill,
  },
]);

export const Mark = style([
  DefaultReset,
  {
    ...onImage,
    position: 'absolute',
    right: toRem(3),
    bottom: toRem(3),
    padding: `0 ${toRem(4)}`,
    borderRadius: config.radii.R300,
  },
]);
