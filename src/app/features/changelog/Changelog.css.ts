import { style } from '@vanilla-extract/css';
import { config, toRem } from 'folds';

export const ChangelogContent = style({
  padding: `${config.space.S700} ${config.space.S400}`,
  maxWidth: toRem(720),
  margin: '0 auto',
  width: '100%',
});
