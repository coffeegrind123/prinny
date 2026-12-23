import { globalStyle, style } from '@vanilla-extract/css';
import { config, toRem } from 'folds';
import { MOBILE_MEDIA } from '../../design/scope';

export const OwnProfileCard = style({
  width: toRem(320),
  maxHeight: `calc(100dvh - ${toRem(16)})`,
  overflowY: 'auto',
});

export const SectionTitle = style({
  padding: `${config.space.S100} ${config.space.S200}`,
});

export const AccountRow = style({
  height: 'auto',
  minHeight: toRem(44),
  '@media': { [MOBILE_MEDIA]: { minHeight: toRem(48) } },
});

// A press on the badge is a press on the avatar under it.
export const OwnAvatarPresence = style({});
globalStyle(`${OwnAvatarPresence} > div:first-child:not(:last-child)`, { pointerEvents: 'none' });
