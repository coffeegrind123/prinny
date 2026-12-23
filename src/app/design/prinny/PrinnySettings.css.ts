import { globalStyle } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';
import { Avatar } from '../../../../vendor/folds/src/components/avatar/Avatar.css';
import { Button } from '../../../../vendor/folds/src/components/button/Button.css';
import { Chip } from '../../../../vendor/folds/src/components/chip/Chip.css';
import { IconButton } from '../../../../vendor/folds/src/components/icon-button/IconButton.css';
import { Input } from '../../../../vendor/folds/src/components/input/Input.css';
import { MenuItem } from '../../../../vendor/folds/src/components/menu/MenuItem.css';
import { Modal } from '../../../../vendor/folds/src/components/modal/Modal.css';
import { Scroll } from '../../../../vendor/folds/src/components/scroll/Scroll.css';
import { Text } from '../../../../vendor/folds/src/components/text/Text.css';
import * as page from '../../components/page/style.css';
import * as roomRows from '../../features/common-settings/styles.css';
import * as roomSettingsRows from '../../features/room-settings/styles.css';
import * as profile from '../../features/settings/account/ProfilePreview.css';
import * as settings from '../../features/settings/styles.css';
import { MOBILE_MEDIA } from '../scope';
import { design } from './PrinnyTokens.css';
import { base, scoped, sel } from './selector';

/*
 * Settings, a room's and a space's too. PrinnySurfaces draws the dialog and
 * rules its rows; this is what is in them.
 */

const DESKTOP_MEDIA = 'screen and (min-width: 751px)';
const CONTROL = toRem(36);
const CONTROL_TOUCH = toRem(38.3);

const dialog = `${base(Modal)}:has(> * > ${sel(page.PageRoot)}, > ${sel(page.PageRoot)})`;
const content = `${dialog} ${sel(page.PageContent)}`;
const row = `:is(${[
  settings.SequenceCardStyle,
  roomRows.SequenceCardStyle,
  roomSettingsRows.SequenceCardStyle,
]
  .map(sel)
  .join(', ')})`;
const button = base(Button);
const textSize = (size: keyof typeof Text.classNames.variants.size) =>
  sel(Text.classNames.variants.size[size]);
const small = { fontSize: config.fontSize.T200, lineHeight: config.lineHeight.T200 };

/* ── The menu ─────────────────────────────────────────────────────────────── */

const menuItem = `${dialog} ${base(page.PageNav)} ${base(MenuItem)}`;
globalStyle(scoped(menuItem), {
  '@media': { [DESKTOP_MEDIA]: { height: toRem(32) } },
});
globalStyle(scoped(`${sel(settings.SettingsMenu)} > * > *`), {
  '@media': { [DESKTOP_MEDIA]: { marginTop: 0 } },
});
globalStyle(scoped(`${sel(settings.SettingsMenu)} > div`), {
  gap: 0,
  '@media': { [MOBILE_MEDIA]: { gap: toRem(2) } },
});
globalStyle(scoped(sel(settings.SettingsMenuGroup)), { paddingBottom: toRem(6) });
// Logout is one more row, under the rest.
const logout = `${dialog} ${button}[data-logout]`;
globalStyle(scoped(logout), {
  height: CONTROL,
  justifyContent: 'flex-start',
  gap: toRem(10),
  padding: `0 ${toRem(10)}`,
  borderRadius: design.Radius.Medium,
  '@media': { [MOBILE_MEDIA]: { height: toRem(41.7) } },
});
globalStyle(scoped(`${logout}:hover`), { backgroundColor: design.Tint.Hover });

globalStyle(scoped(`${dialog} ${base(page.PageHeader)} ${base(IconButton)} > svg`), {
  width: toRem(18),
  height: toRem(18),
});

// As on the pages: no margin for a bar that is hidden.
globalStyle(scoped(`${dialog} ${base(Scroll)}:has(> ${sel(page.PageContent)})`), {
  paddingRight: 0,
});

/* ── Sections and the names in them ───────────────────────────────────────── */

// Some pages head their sections with a label where others have an h3.
globalStyle(
  scoped(
    `${content} :has(> ${row}) > ${textSize('L400')}`,
    `${content} :has(+ ${row}) > ${textSize('L400')}`,
  ),
  {
    ...small,
    color: design.Ink.Dim,
  },
);
// What names a field is as large, and full strength.
globalStyle(scoped(`${content} ${row} ${textSize('L400')}:is(p, label, span)`), {
  ...small,
  fontWeight: config.fontWeight.W500,
});
globalStyle(scoped(`${content} [data-setting] > * > ${textSize('T300')}`), {
  fontWeight: config.fontWeight.W500,
});
globalStyle(scoped(`${content} [data-setting] > * > ${textSize('T200')}`), {
  maxWidth: toRem(520),
});

// A card holding several settings rules them apart as if each had its own.
globalStyle(scoped(`${content} ${row}:has(> [data-setting] ~ [data-setting])`), { gap: 0 });
globalStyle(scoped(`${content} ${row} > [data-setting] ~ [data-setting]`), {
  marginTop: toRem(12),
  paddingTop: toRem(12),
  borderTop: `1px solid ${design.Tint.Line}`,
});
globalStyle(scoped(`${content} ${row} > [data-setting] + :not([data-setting])`), {
  marginTop: toRem(8),
});
globalStyle(scoped(`${content} [data-setting] > * > form`), {
  marginTop: `${toRem(6)} !important`,
});

/* ── Buttons in a row are plain; the page has no main action ──────────────── */

const rowButton = `${content} ${button}`;
globalStyle(scoped(`${rowButton}${sel(Button.classNames.variants.size['300'])}`), {
  height: CONTROL,
  padding: `0 ${toRem(14)}`,
  borderRadius: design.Radius.Medium,
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});
globalStyle(scoped(`${rowButton}${sel(Button.classNames.variants.size['300'])} > ${base(Text)}`), {
  fontSize: config.fontSize.T300,
  lineHeight: config.lineHeight.T300,
});
const { variant, fill } = Button.classNames.variants;
const loud = `${rowButton}:not([type=submit])${sel(fill.Solid)}:is(${sel(variant.Primary)}, ${sel(variant.Success)})`;
globalStyle(scoped(loud), {
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
  boxShadow: design.Shade.Lift,
});
globalStyle(scoped(`${loud}:hover`), { backgroundColor: color.Secondary.ContainerHover });
// Save is the main action while there is something to save, in the accent like any other.
globalStyle(scoped(`${rowButton}[type=submit]${sel(fill.Solid)}${sel(variant.Success)}`), {
  backgroundColor: color.Primary.Main,
  color: color.Primary.OnMain,
});
globalStyle(
  scoped(
    `${rowButton}[type=submit]:disabled:not(:has(svg)):not([data-dialog-actions] *):not([data-room-profile] *)`,
  ),
  { display: 'none' },
);
globalStyle(scoped(`${content} ${row} ${base(Chip)}:not([role=radio])`), {
  borderRadius: design.Radius.Small,
});

/* ── Profile: the banner, your picture over its edge, and the fields ──────── */

/*
 *   ┌────────────────────────────────────┐
 *   │ banner                             │
 *   │ ┌────┐                             │
 *   └─│ A  │─────────────────────────────┘
 *     └────┘   (Change Picture) (Change Banner)
 */
const pictures = sel(profile.Pictures);
globalStyle(scoped(pictures), {
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto auto',
  gap: `${toRem(8)} ${toRem(8)}`,
  alignItems: 'start',
});
// Each is a settings row of its own; only its parts take a place in the grid.
globalStyle(
  scoped(
    `${pictures} > div`,
    `${pictures} > div > div:not(:has(> ${base(Avatar)}))`,
    `${pictures} > div > div > div:not([data-part]):not(${base(Text)})`,
  ),
  { display: 'contents' },
);
// "Avatar" and "Banner", which the buttons say.
globalStyle(scoped(`${pictures} > div > div > ${base(Text)}`), { display: 'none' });
globalStyle(scoped(`${pictures} [data-part=banner]`), {
  gridArea: '1 / 1 / 2 / -1',
  width: '100%',
  height: toRem(112),
  aspectRatio: 'auto !important',
  borderRadius: `${design.Radius.Medium} !important`,
  backgroundColor: design.Surface.Inset,
});
globalStyle(scoped(`${pictures} [data-part=banner] ${base(Text)}`), { display: 'none' });
globalStyle(scoped(`${pictures} > div > div:has(> ${base(Avatar)})`), {
  gridArea: '2 / 1',
  position: 'relative',
  marginTop: toRem(-36),
  marginLeft: toRem(16),
});
globalStyle(scoped(`${pictures} ${base(Avatar)}`), {
  width: toRem(72),
  height: toRem(72),
  boxShadow: `0 0 0 ${toRem(4)} ${design.Surface.Page}`,
});
globalStyle(scoped(`${pictures} [data-part=actions]`), {
  gridRow: '2',
  gap: toRem(4),
});
globalStyle(scoped(`${pictures} > div:first-child [data-part=actions]`), { gridColumn: '3' });
globalStyle(scoped(`${pictures} > div:last-child [data-part=actions]`), { gridColumn: '4' });
// On a phone the two buttons need the whole width, so they share the line below.
globalStyle(scoped(`${pictures} > div [data-part=actions]`), {
  '@media': { [MOBILE_MEDIA]: { gridRow: '3', flexWrap: 'wrap' } },
});
globalStyle(scoped(`${pictures} > div:first-child [data-part=actions]`), {
  '@media': { [MOBILE_MEDIA]: { gridColumn: '1 / 3' } },
});
globalStyle(scoped(`${pictures} > div:last-child [data-part=actions]`), {
  '@media': { [MOBILE_MEDIA]: { gridColumn: '3 / 5' } },
});
globalStyle(scoped(`${pictures} [data-part=progress]`), { gridColumn: '1 / -1' });
// A field says what it is for under itself.
globalStyle(scoped(`${sel(profile.EditorColumn)} ${row} > div > div > ${textSize('T200')}`), {
  order: 1,
});
globalStyle(scoped(`${sel(profile.EditorColumn)} ${row} > div > div`), { gap: toRem(6) });

/* ── A room's name, picture and topic ─────────────────────────────────────── */

const roomProfile = '[data-room-profile]';
globalStyle(scoped(`${roomProfile} > :first-child`), {
  flexDirection: 'row-reverse',
  justifyContent: 'flex-end',
  alignItems: 'center',
});
globalStyle(scoped(`${roomProfile} > :first-child > :first-child > ${textSize('L400')}`), {
  display: 'none',
});
globalStyle(scoped(`${roomProfile} ${base(Avatar)}`), { width: toRem(72), height: toRem(72) });
globalStyle(scoped(`${roomProfile} > :last-child`), {
  flexDirection: 'row-reverse',
  justifyContent: 'flex-start',
  gap: toRem(8),
});

/* ── Fields ───────────────────────────────────────────────────────────────── */

globalStyle(
  scoped(`${content} ${row} ${base(Input)}${sel(Input.classNames.variants.variant.Secondary)}`),
  {
    backgroundColor: design.Surface.Inset,
  },
);
