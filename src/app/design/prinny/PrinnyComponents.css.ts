import { globalStyle, keyframes } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';
// folds does not export its stylesheets, so the overrides import the modules
// directly and key off the very classes folds puts on its elements.
import { Badge } from '../../../../vendor/folds/src/components/badge/Badge.css';
import { Button } from '../../../../vendor/folds/src/components/button/Button.css';
import { Checkbox } from '../../../../vendor/folds/src/components/checkbox/Checkbox.css';
import { Chip } from '../../../../vendor/folds/src/components/chip/Chip.css';
import { Dialog } from '../../../../vendor/folds/src/components/dialog/Dialog.css';
import { Header } from '../../../../vendor/folds/src/components/header/Header.css';
import { IconButton } from '../../../../vendor/folds/src/components/icon-button/IconButton.css';
import { Input } from '../../../../vendor/folds/src/components/input/Input.css';
import { Line } from '../../../../vendor/folds/src/components/line/Line.css';
import { Menu } from '../../../../vendor/folds/src/components/menu/Menu.css';
import { MenuItem } from '../../../../vendor/folds/src/components/menu/MenuItem.css';
import { Modal } from '../../../../vendor/folds/src/components/modal/Modal.css';
import { Overlay } from '../../../../vendor/folds/src/components/overlay/Overlay.css';
import {
  PopOut,
  PopOutContainer,
} from '../../../../vendor/folds/src/components/pop-out/PopOut.css';
import { Switch, SwitchThumb } from '../../../../vendor/folds/src/components/switch/Switch.css';
import { TextArea } from '../../../../vendor/folds/src/components/text-area/TextArea.css';
import { Tooltip } from '../../../../vendor/folds/src/components/tooltip/Tooltip.css';
import * as reply from '../../components/message/Reply.css';
import * as dnd from '../../features/lobby/DnD.css';
import * as following from '../../features/room/RoomViewFollowing.css';
import { MOBILE_MEDIA, PRINNY } from '../scope';
import { FAST, design } from './PrinnyTokens.css';
import { base, scoped, sel } from './selector';

/** folds sizes three steps of button; the design has two heights, and a third on touch. */
const CONTROL = toRem(36);
const CONTROL_SMALL = toRem(28);
/** 44px at the phone's 115% root size. */
const CONTROL_TOUCH = toRem(38.3);

/** Fill variants whose colour is neutral, as opposed to accent or status. */
const NEUTRAL = ['Background', 'Surface', 'SurfaceVariant'] as const;

/* ── Buttons ──────────────────────────────────────────────────────────────── */

const button = base(Button);
const buttonSizes = Button.classNames.variants.size;

globalStyle(scoped(button), {
  fontWeight: config.fontWeight.W500,
  transition: `background-color ${FAST}, filter ${FAST}`,
});

globalStyle(scoped(`${button}${sel(buttonSizes['400'])}`), {
  height: CONTROL,
  padding: `0 ${toRem(14)}`,
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});

globalStyle(scoped(`${button}${sel(buttonSizes['500'])}`), {
  height: toRem(44),
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});

// The edge is a shadow, so it takes no room and every variant has the same one.
globalStyle(scoped(button), { borderWidth: 0, boxShadow: design.Shade.Edge });

// A solid Secondary button is folds' plain action, and fills with the text
// colour: louder than the primary. The plain action here is the raised one.
const plainAction = `${button}${sel(Button.classNames.variants.fill.Solid)}${sel(Button.classNames.variants.variant.Secondary)}`;
globalStyle(scoped(plainAction), {
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
});
globalStyle(scoped(`${plainAction}:hover`, `${plainAction}:focus-visible`), {
  backgroundColor: color.Secondary.ContainerHover,
});

/* ── Icon buttons: quiet until used ───────────────────────────────────────── */

const iconButton = base(IconButton);

globalStyle(scoped(iconButton), {
  transition: `background-color ${FAST}, color ${FAST}`,
  boxShadow: 'none',
});

const quiet = NEUTRAL.map(
  (variant) =>
    `${iconButton}${sel(IconButton.classNames.variants.fill.None)}${sel(IconButton.classNames.variants.variant[variant])}`,
);
globalStyle(scoped(...quiet), { color: design.Ink.Dim });
globalStyle(
  scoped(...quiet.flatMap((q) => [`${q}:hover`, `${q}:focus-visible`, `${q}[aria-pressed=true]`])),
  { color: design.Ink.Main, backgroundColor: design.Tint.Hover },
);
globalStyle(scoped(...quiet.flatMap((q) => [`${q}:active`, `${q}[aria-pressed=true]`])), {
  backgroundColor: design.Tint.Press,
});

/* ── Chips ────────────────────────────────────────────────────────────────── */

const chip = base(Chip);

globalStyle(scoped(chip), { borderWidth: 0, transition: `background-color ${FAST}` });
globalStyle(scoped(`${chip}${sel(Chip.classNames.variants.size['400'])}`), {
  height: CONTROL_SMALL,
  padding: `0 ${toRem(10)}`,
  '@media': { [MOBILE_MEDIA]: { height: toRem(31.3) } },
});
globalStyle(
  scoped(...Object.values(Chip.classNames.variants.radii).map((r) => `${chip}${sel(r)}`)),
  {
    borderRadius: design.Radius.Small,
  },
);
globalStyle(
  scoped(
    `${chip}[aria-pressed=true]`,
    `${chip}[aria-selected=true]`,
    `${chip}${sel(Chip.classNames.variants.fill.Soft)}`,
    `${chip}${sel(Chip.classNames.variants.outlined.true)}`,
  ),
  { boxShadow: design.Shade.Edge },
);

// Filters mark the active one in Success green or in the accent; selection is
// always the raised fill.
const activeFilter = (['Success', 'Primary'] as const).map(
  (variant) =>
    `${chip}:is([aria-pressed=true], [aria-selected=true])${sel(Chip.classNames.variants.variant[variant])}`,
);
globalStyle(scoped(...activeFilter), {
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
});

/* ── Fields: set into whatever they are on ────────────────────────────────── */

const input = base(Input);
const textArea = base(TextArea);
const fieldLine = `inset 0 0 0 1px ${design.Tint.Line}`;

globalStyle(scoped(input, textArea), {
  boxShadow: fieldLine,
  borderRadius: design.Radius.Medium,
  transition: `box-shadow ${FAST}`,
});
globalStyle(scoped(`${input}${sel(Input.classNames.variants.size['400'])}`), {
  height: CONTROL,
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});
globalStyle(scoped(`${input}${sel(Input.classNames.variants.size['500'])}`), {
  height: toRem(44),
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});
globalStyle(scoped(`${input}:focus-within`, `${textArea}:focus`, `${textArea}:focus-within`), {
  boxShadow: `inset 0 0 0 1.5px ${color.Primary.Main}`,
});

// folds pairs a field with its container by hand, and Background on Surface
// is darker than the page: a hole, where the design wants an inset.
globalStyle(
  scoped(
    `${input}${sel(Input.classNames.variants.variant.Background)}`,
    `${textArea}${sel(TextArea.classNames.variants.variant.Background)}`,
  ),
  { backgroundColor: design.Surface.Inset },
);

/* ── Switch ───────────────────────────────────────────────────────────────── */

const switchBase = base(Switch);
const thumb = sel(SwitchThumb);

globalStyle(scoped(switchBase), {
  width: toRem(40),
  height: toRem(24),
  boxShadow: 'none',
  backgroundColor: design.Tint.Press,
  position: 'relative',
  transition: `background-color ${FAST}`,
});
// The switch is 24px tall; this gives a finger the full row height to hit.
globalStyle(scoped(`${switchBase}::before`), {
  content: '""',
  position: 'absolute',
  inset: `${toRem(-10)} 0`,
});
globalStyle(scoped(`${switchBase}[aria-checked=false]`), {
  opacity: 1,
  // Only the track says this is a switch, so its edge is stronger than a button's.
  boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${design.Ink.Main} 45%, transparent)`,
});
globalStyle(scoped(`${switchBase}[aria-checked=true]`), { backgroundColor: color.Primary.Main });
globalStyle(scoped(`${switchBase} ${thumb}`), {
  width: toRem(18),
  height: toRem(18),
  transform: `translateX(${toRem(3)})`,
  backgroundColor: design.Ink.Dim,
  // folds draws a check in the knob; matching the knob's colour hides it.
  color: 'transparent',
  transition: `transform ${FAST}, background-color ${FAST}`,
});
globalStyle(scoped(`${switchBase}[aria-checked=true] ${thumb}`), {
  transform: `translateX(${toRem(19)})`,
  backgroundColor: color.Primary.OnMain,
  color: 'transparent',
});

globalStyle(scoped(base(Checkbox)), { borderRadius: design.Radius.Small });

/* ── Badges: always round, never outlined ─────────────────────────────────── */

globalStyle(scoped(`${base(Badge)}${sel(Badge.classNames.variants.size['400'])}`), {
  height: toRem(20),
  minWidth: toRem(20),
  padding: `0 ${toRem(6)}`,
  borderRadius: config.radii.Pill,
  fontVariantNumeric: 'tabular-nums',
});

/* ── Menus ────────────────────────────────────────────────────────────────── */

const menu = base(Menu);
const menuItem = base(MenuItem);

const MenuIn = keyframes({ from: { opacity: 0, transform: 'scale(0.97)' } });

globalStyle(scoped(menu), {
  // Fields and rows inside ask for Surface; on a menu that is the raised step.
  vars: {
    [color.Surface.Container]: design.Surface.Raised,
    [color.Surface.ContainerLine]: design.Tint.Line,
  },
  backgroundColor: design.Surface.Raised,
  border: 'none',
  borderRadius: design.Radius.Large,
  boxShadow: design.Shade.Float,
  animation: `${MenuIn} ${FAST}`,
});

globalStyle(scoped(menuItem), {
  gap: toRem(10),
  borderRadius: design.Radius.Medium,
  transition: `background-color ${FAST}`,
});
globalStyle(scoped(`${menuItem}${sel(MenuItem.classNames.variants.size['300'])}`), {
  height: CONTROL,
  padding: `0 ${toRem(10)}`,
  '@media': { [MOBILE_MEDIA]: { height: toRem(41.7) } },
});
globalStyle(
  scoped(
    `${menuItem}:not(:hover):not(:focus-visible):not(:active):not([aria-pressed=true]):not([data-picked=true])`,
  ),
  { backgroundColor: 'transparent' },
);
globalStyle(scoped(`${menuItem}:hover`, `${menuItem}:focus-visible`), {
  backgroundColor: design.Tint.Hover,
});
globalStyle(
  scoped(`${menuItem}:active`, `${menuItem}[aria-pressed=true]`, `${menuItem}[data-picked=true]`),
  {
    backgroundColor: design.Tint.Press,
  },
);

// Action menus put each row's icon after its label. The design leads with it,
// so the labels share an edge. A row that already has a leading icon keeps its
// trailing one (a check, a chevron) where it is.
const trailingIconOnly = `${menu} ${menuItem}[data-ui-after=true]:not([data-ui-before=true])`;
globalStyle(scoped(`${trailingIconOnly} > svg:last-child`), {
  order: -1,
  color: design.Ink.Dim,
});
globalStyle(
  scoped(
    `${trailingIconOnly}${sel(MenuItem.classNames.variants.variant.Critical)} > svg:last-child`,
  ),
  { color: 'inherit' },
);

globalStyle(scoped(`${menu} ${base(Line)}`), {
  borderColor: design.Tint.Line,
  margin: `0 ${toRem(14)}`,
});

globalStyle(scoped(base(Tooltip)), {
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
  border: 'none',
  borderRadius: design.Radius.Small,
  boxShadow: design.Shade.Float,
});

/* ── Dialogs ──────────────────────────────────────────────────────────────── */

globalStyle(scoped(base(Dialog), base(Modal)), {
  border: 'none',
  borderRadius: design.Radius.Large,
  boxShadow: design.Shade.Float,
  animation: `${MenuIn} ${FAST}`,
});

// Dialogs title themselves with a tinted, ruled bar. The design has neither.
globalStyle(scoped(`${base(Dialog)} ${base(Header)}`, `${base(Modal)} ${base(Header)}`), {
  borderBottomWidth: '0 !important',
  backgroundColor: 'transparent',
});

globalStyle(scoped(`${base(Dialog)} ${base(Header)}`), {
  height: toRem(52),
  paddingLeft: `${toRem(20)} !important`,
  paddingRight: `${toRem(10)} !important`,
});
globalStyle(scoped(`${base(Dialog)} ${base(Header)} ${iconButton} > svg`), {
  width: toRem(18),
  height: toRem(18),
  color: design.Ink.Dim,
});
globalStyle(scoped(`${base(Dialog)} ${base(Header)} + *`), {
  padding: `${toRem(2)} ${toRem(20)} ${toRem(20)} !important`,
});
// One line for a question, a little more for something to fill in.
globalStyle(scoped(base(Dialog)), { width: toRem(400), maxWidth: `calc(100vw - ${toRem(32)})` });
globalStyle(scoped(`${base(Dialog)}:has(input, textarea)`), { width: toRem(460) });
globalStyle(scoped(`${base(Modal)} [style*='border-top-width']`), {
  borderColor: design.Tint.Line,
});

// What can be done stands at the right, the main button last. Some dialogs list
// the main one first and stack them, which Classic keeps.
globalStyle(
  scoped(`${base(Dialog)} div:has(> ${button} + ${button}):not(:has(> :not(${button})))`),
  { flexDirection: 'row-reverse', justifyContent: 'flex-start', flexWrap: 'wrap', gap: toRem(8) },
);
globalStyle(scoped('[data-dialog-actions]'), {
  flexDirection: 'row !important' as 'row',
  justifyContent: 'flex-end !important',
});

// Times and dates are picked from a popover, and set into the dialog like a field.
globalStyle(scoped(`${chip}[data-picker-field]`), {
  height: CONTROL,
  padding: `0 ${toRem(12)}`,
  borderRadius: design.Radius.Medium,
  backgroundColor: design.Surface.Inset,
  boxShadow: fieldLine,
});

// A menu that opened a dialog is done. It is still mounted, since it owns the
// dialog, and closes with it (see FocusTrap).
globalStyle(
  scoped(`${sel(PopOut)}:has(> ${sel(PopOutContainer)} > ${menu}):has(~ ${sel(Overlay)})`),
  // Not `visibility`: its focus trap resumes before it closes, and needs something it can focus.
  { opacity: 0, pointerEvents: 'none' },
);

/* ── On phones a tap counts on 44px, whatever is drawn ────────────────────── */

const smallControls = [
  chip,
  button,
  iconButton,
  sel(reply.Reply),
  base(following.RoomViewFollowing),
];
// `:where` weighs nothing, so a control that is placed absolutely stays so.
globalStyle(`:where(${scoped(...smallControls)})`, {
  '@media': { [MOBILE_MEDIA]: { position: 'relative' } },
});
globalStyle(scoped(...smallControls.map((control) => `${control}:is(button, a)::after`)), {
  '@media': {
    [MOBILE_MEDIA]: {
      content: '""',
      position: 'absolute',
      top: '50%',
      left: '50%',
      width: `max(100%, ${CONTROL_TOUCH})`,
      height: `max(100%, ${CONTROL_TOUCH})`,
      transform: 'translate(-50%, -50%)',
      zIndex: 1,
    },
  },
});
// Inside a message there is no room for 44; 24 is the least a target may be.
globalStyle(scoped(sel(reply.Reply)), { '@media': { [MOBILE_MEDIA]: { minHeight: toRem(24) } } });
// Rooms are not dragged by touch, and the strips they drop on lie over the buttons' edges.
globalStyle(scoped(sel(dnd.AfterSpaceItemDropTarget), sel(dnd.AfterRoomItemDropTarget)), {
  '@media': { [MOBILE_MEDIA]: { pointerEvents: 'none' } },
});

/* ── High contrast mode drops fills and shadows, which are all that edges these ─ */

globalStyle(scoped(button, input, textArea, switchBase, menu, base(Dialog), base(Modal)), {
  '@media': { '(forced-colors: active)': { border: '1px solid ButtonBorder' } },
});

globalStyle(PRINNY, { accentColor: color.Primary.Main });
