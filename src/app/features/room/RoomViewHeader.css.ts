import { style } from '@vanilla-extract/css';
import { config } from 'folds';

export const HeaderTopic = style({
  ':hover': {
    cursor: 'pointer',
    opacity: config.opacity.P500,
    textDecoration: 'underline',
  },
});

/** Hook for the Prinny design, which draws it at the size of a message's avatar. */
export const HeaderAvatar = style({});
