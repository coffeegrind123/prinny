import { style } from '@vanilla-extract/css';
import { config, toRem } from 'folds';
import { ThemeCard, ThemeSwatch, ThemeSwatchAccent } from '../features/settings/menu/ThemeGrid.css';

export const DesignCard = style([
  ThemeCard,
  { flex: '1 1 0', minWidth: toRem(104), maxWidth: toRem(188) },
]);
export const DesignPicture = style([ThemeSwatch, { height: toRem(60) }]);

const page = {
  gridColumn: 2,
  display: 'flex',
  alignItems: 'flex-end',
  justifyContent: 'flex-end',
  padding: toRem(5),
} as const;

/** Prinny: the page is told from the columns by its colour. */
export const PlainPage = style({
  ...page,
  borderLeft: `${config.borderWidth.B300} solid rgba(128, 128, 128, 0.25)`,
});
/** Classic: columns with rules between them. */
export const RuledPage = style({
  ...page,
  borderLeft: `${config.borderWidth.B300} solid rgba(128, 128, 128, 0.5)`,
});
export const PictureAccent = ThemeSwatchAccent;
