import { style } from '@vanilla-extract/css';
import { toRem } from 'folds';

export const OwnProfileCard = style({
  width: toRem(320),
  maxHeight: `calc(100dvh - ${toRem(16)})`,
  overflowY: 'auto',
});
