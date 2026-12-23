import { style } from '@vanilla-extract/css';
import { config, toRem } from 'folds';
import { MOBILE_MEDIA } from '../../design/scope';

export const SequenceCardStyle = style({
  padding: config.space.S300,
});

/** The list of pages. On phones it is a screen of its own, with room for taller rows. */
export const SettingsMenu = style({
  display: 'flex',
  flexDirection: 'column',
  gap: config.space.S400,
  padding: `${config.space.S100} ${config.space.S200} ${config.space.S700}`,
});

export const SettingsMenuGroup = style({
  padding: `0 ${config.space.S200}`,
  opacity: config.opacity.P300,
});

export const SettingsMenuItem = style({
  '@media': {
    [MOBILE_MEDIA]: { height: 'auto', minHeight: toRem(52) },
  },
});

export const SettingsHit = style({
  height: 'auto',
  minHeight: toRem(52),
  paddingTop: config.space.S100,
  paddingBottom: config.space.S100,
});
