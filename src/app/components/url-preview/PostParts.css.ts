import { style } from '@vanilla-extract/css';
import { DefaultReset, config, toRem } from 'folds';

/**
 *   ◯  Name (@handle) | link
 *      Text
 *      💬 2     🔁 3     ♥ 12
 */
export const TextPost = style([DefaultReset, { display: 'flex', minWidth: 0 }]);

export const TextPostAvatar = style([
  DefaultReset,
  {
    flexShrink: 0,
    width: toRem(40),
    height: toRem(40),
    margin: `${config.space.S200} 0 ${config.space.S200} ${config.space.S300}`,
    borderRadius: '50%',
    objectFit: 'cover',
  },
]);

/** Evenly spread, so a count stands in the same place on every post. */
export const Stats = style([
  DefaultReset,
  {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    maxWidth: toRem(280),
    marginTop: config.space.S100,
    opacity: config.opacity.P300,
  },
]);

export const Stat = style([
  DefaultReset,
  { display: 'flex', alignItems: 'center', gap: config.space.S100 },
]);
