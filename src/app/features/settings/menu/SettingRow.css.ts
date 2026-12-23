import { keyframes, style } from '@vanilla-extract/css';
import { color, config } from 'folds';

export const More = style({
  color: color.Surface.OnContainer,
  fontWeight: config.fontWeight.W500,
  cursor: 'pointer',
  ':hover': { textDecoration: 'underline' },
});

export const PageLink = style({
  display: 'flex',
  alignItems: 'center',
  gap: config.space.S300,
  width: '100%',
  padding: `${config.space.S300} 0`,
  cursor: 'pointer',
  textAlign: 'left',
  opacity: config.opacity.P300,
  ':hover': { opacity: 1 },
});

const FoundAnime = keyframes({
  '0%, 40%': { backgroundColor: color.Warning.Container },
});

/** The setting a search led to. */
export const Found = style({
  borderRadius: config.radii.R300,
  animation: `${FoundAnime} 1.8s ease-out`,
});
