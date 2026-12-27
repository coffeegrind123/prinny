import { globalStyle, keyframes } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';
import { Badge } from '../../../../vendor/folds/src/components/badge/Badge.css';
import { Chip } from '../../../../vendor/folds/src/components/chip/Chip.css';
import { IconButton } from '../../../../vendor/folds/src/components/icon-button/IconButton.css';
import { Line } from '../../../../vendor/folds/src/components/line/Line.css';
import { Modal } from '../../../../vendor/folds/src/components/modal/Modal.css';
import { Scroll } from '../../../../vendor/folds/src/components/scroll/Scroll.css';
import * as page from '../../components/page/style.css';
import * as sidebar from '../../components/sidebar/Sidebar.css';
import * as nav from '../../components/nav/styles.css';
import * as presence from '../../components/presence/styles.css';
import { ResizeHandle } from '../../components/resize-handle/ResizeHandle.css';
import * as editor from '../../components/editor/Editor.css';
import * as layout from '../../components/message/layout/layout.css';
import * as members from '../../features/room/MembersDrawer.css';
import * as thread from '../../features/room/thread/ThreadPanel.css';
import * as timeline from '../../features/room/RoomTimeline.css';
import * as message from '../../features/room/message/styles.css';
import * as auth from '../../pages/auth/styles.css';
import { MOBILE_MEDIA, PRINNY } from '../scope';
import { MENTION_AMBER } from './palette';
import { FAST, design } from './PrinnyTokens.css';
import { base, scoped, sel } from './selector';

/*
 * The shell. Same columns in the same places as Classic. They fill the window
 * and meet at a line; the page is told from the rest by its colour:
 *
 *   ┌──────┬────────────────┬───────────────────────┬────────────────────┐
 *   │ rail │ room list      │ page                  │ members            │
 *   │      │ ▓ selected row │ header (no rule)      │                    │
 *   │      │                │ timeline              │                    │
 *   │      │                │ [ composer          ] │                    │
 *   └──────┴────────────────┴───────────────────────┴────────────────────┘
 *             the lines beside the page are the resize handles
 */

/** Between two columns. */
const COLUMN_LINE = `1px solid ${design.Tint.Line}`;

globalStyle(PRINNY, { backgroundColor: design.Surface.Canvas });

/* ── Rail ─────────────────────────────────────────────────────────────────── */

globalStyle(scoped(sel(sidebar.Sidebar)), {
  width: toRem(64),
  borderRight: COLUMN_LINE,
});
globalStyle(scoped(sel(sidebar.SidebarStack)), { gap: toRem(4), padding: `${toRem(8)} 0` });

const railItem = base(sidebar.SidebarItem);
const railTile = base(sidebar.SidebarAvatar);
const activeItem = sel(sidebar.SidebarItem.classNames.variants.active.true);

// Selection is the raised tile, as in every other list, and Classic's marker on
// the window's edge: short while pointed at, tall on where you are. Its hover
// nudge goes, so the marker has no gap to cover.
globalStyle(scoped(`${railItem}`, `${railItem}:hover`), { transform: 'none' });
globalStyle(scoped(`${railItem}::before`, `${railItem}:hover::before`), {
  left: toRem(-7.5),
  width: toRem(4),
  height: toRem(18),
});
globalStyle(scoped(`${railItem}${activeItem}::before`), { height: toRem(32) });
globalStyle(scoped(railItem), {
  width: toRem(48),
  height: toRem(48),
  minWidth: 0,
  borderRadius: design.Radius.Medium,
  transition: `background-color ${FAST}`,
});
globalStyle(scoped(`${railItem}:hover`), { backgroundColor: design.Tint.Hover });
globalStyle(scoped(`${railItem}${activeItem}`), {
  backgroundColor: design.Surface.Raised,
});
// Your own avatar has its presence around it.
const ownTile = `${railItem} > ${sel(presence.AvatarPresence)} > ${railTile}`;
globalStyle(scoped(`${railItem} > ${railTile}`, ownTile), {
  width: toRem(36),
  height: toRem(36),
  borderRadius: '28%',
  borderWidth: 0,
});
// The icon-only entries are drawn as outlined boxes; here the tile is the box.
globalStyle(scoped(`${railTile}${sel(sidebar.SidebarAvatar.classNames.variants.outlined.true)}`), {
  backgroundColor: 'transparent',
  color: design.Ink.Dim,
});
globalStyle(scoped(`${railItem}:hover > ${railTile}`, `${railItem}${activeItem} > ${railTile}`), {
  color: design.Ink.Main,
});
globalStyle(scoped(base(sidebar.SidebarItemBadge)), {
  left: 'auto',
  right: toRem(-3),
  top: toRem(-1),
  borderRadius: config.radii.Pill,
  boxShadow: `0 0 0 2px ${design.Surface.Canvas}`,
});
globalStyle(scoped(sel(sidebar.SidebarItemUnreadPill)), { left: toRem(-7) });

// A folder's tile is the item itself, so an open one grows with its contents.
globalStyle(scoped(`${railItem}:has(> ${base(sidebar.SidebarFolder)})`), { height: 'auto' });
globalStyle(scoped(base(sidebar.SidebarFolder)), {
  width: toRem(48),
  minHeight: toRem(48),
  padding: toRem(6),
  outline: 'none',
  borderRadius: design.Radius.Medium,
  backgroundColor: design.Tint.Hover,
  alignContent: 'center',
  justifyContent: 'center',
});

/* ── Columns ──────────────────────────────────────────────────────────────── */

globalStyle(scoped(`${sel(page.PageRoot)} > ${base(Line)}`, `${sel(page.Page)} + ${base(Line)}`), {
  borderColor: design.Tint.Line,
});
globalStyle(scoped(`${sel(ResizeHandle)}:not(:hover):not(:focus-visible):not([data-dragging])`), {
  backgroundColor: design.Tint.Line,
  // On a phone each column is a screen of its own.
  '@media': { [MOBILE_MEDIA]: { width: 0 } },
});

/* ── The page ─────────────────────────────────────────────────────────────── */

// A room draws its header outside its `Page` (Room.tsx stacks header, banners
// and page in one column), so there the column is the page.
const plainPage = sel(page.Page);
const headedColumn = `div:has(> ${base(page.PageHeader)}):not(${plainPage})`;
// Settings are pages inside a dialog, which is already a raised surface.
const root = `${sel(page.PageRoot)}:not(${base(Modal)} *)`;
const pages = [`${root} ${plainPage}`, `${root} ${headedColumn}`];

globalStyle(scoped(...pages), { overflow: 'hidden', backgroundColor: design.Surface.Page });
// folds pads a scroller by as much as its hidden bar would take, which on a page is a
// right margin wider than the left one.
globalStyle(scoped(`${root} ${base(Scroll)}:has(> ${sel(page.PageContent)})`), { paddingRight: 0 });
globalStyle(scoped(sel(timeline.TimelineScroll)), {
  '@media': { [MOBILE_MEDIA]: { paddingRight: 0 } },
});

const pageHeader = base(page.PageHeader);
const navHeader = base(page.PageNavHeader);
const headers = [
  pageHeader,
  navHeader,
  sel(members.MembersDrawerHeader),
  sel(thread.ThreadPanelHeader),
];
globalStyle(scoped(...headers), {
  height: toRem(56),
  borderBottomWidth: 0,
  '@media': { [MOBILE_MEDIA]: { height: toRem(50) } },
});
// These two write their rule inline.
globalStyle(scoped(sel(thread.ThreadPanelHeader)), { borderBottomWidth: '0 !important' });
globalStyle(scoped(pageHeader), {
  paddingLeft: design.Space.Page,
  paddingRight: toRem(10),
});
globalStyle(scoped(navHeader, sel(members.MembersDrawerHeader), sel(thread.ThreadPanelHeader)), {
  paddingLeft: toRem(18),
  paddingRight: toRem(10),
  backgroundColor: 'transparent',
});

// On a phone the list is a screen, and this is its title.
globalStyle(scoped(`${root} ${navHeader} h1`), {
  '@media': {
    [MOBILE_MEDIA]: { fontSize: config.fontSize.H2, lineHeight: config.lineHeight.H2 },
  },
});

/* ── Icons are quiet until they are pointed at or on ──────────────────────── */

const ICON = toRem(18);
const quietButtons = [...headers.map((bar) => `${bar} ${base(IconButton)}`), `${railTile}`];
globalStyle(scoped(...quietButtons.map((control) => `${control} > svg`)), {
  width: ICON,
  height: ICON,
});
globalStyle(
  scoped(
    ...headers.map(
      (bar) =>
        `${bar} ${base(IconButton)}:not(:hover):not([aria-pressed=true]):not(:focus-visible)`,
    ),
  ),
  { color: design.Ink.Dim },
);
globalStyle(scoped(...headers.map((bar) => `${bar} ${base(IconButton)}[aria-pressed=true]`)), {
  backgroundColor: design.Surface.Raised,
  boxShadow: design.Shade.Edge,
});

globalStyle(scoped(`${pageHeader} ${base(IconButton)}`), {
  '@media': { 'screen and (min-width: 1125px)': { width: toRem(36), height: toRem(36) } },
});
// A count sits on the icon's corner, not over the icon.
globalStyle(scoped(...headers.map((bar) => `${bar} ${base(IconButton)} > ${base(Badge)}`)), {
  left: 'auto !important',
  right: toRem(-1),
  top: `${toRem(-1)} !important`,
  height: toRem(16),
  minWidth: toRem(16),
  padding: `0 ${toRem(4)}`,
});

/*
 * A hairline under the header, only while something is scrolled under it. The
 * scroller is no relative of the header's, so its position is named and handed
 * down from the page they share.
 */
const HAIRLINE = '--page-scroll';
const Hairline = keyframes({
  from: { boxShadow: 'inset 0 -1px transparent' },
  to: { boxShadow: `inset 0 -1px ${design.Tint.Line}` },
});
globalStyle(scoped(...pages), { timelineScope: HAIRLINE });
globalStyle(
  scoped(sel(timeline.TimelineScroll), `${root} ${base(Scroll)}:has(> ${sel(page.PageContent)})`),
  { scrollTimeline: `${HAIRLINE} block` },
);
globalStyle(scoped(`${root} ${pageHeader}`), {
  animation: `${Hairline} linear both`,
  animationTimeline: HAIRLINE,
  animationRange: `0 ${toRem(8)}`,
});

/* ── Lists ────────────────────────────────────────────────────────────────── */

globalStyle(scoped(sel(page.PageNavContent)), {
  // folds already pads a scroller on the right, by its hidden bar.
  padding: `0 0 ${toRem(24)} ${toRem(8)}`,
});

const row = base(nav.NavItem);
globalStyle(scoped(row), {
  borderRadius: design.Radius.Medium,
  color: design.Ink.Dim,
  transition: `background-color ${FAST}, color ${FAST}`,
  '@media': { [MOBILE_MEDIA]: { minHeight: toRem(41.7) } },
});
// Rows are dimmed by colour; folds' text priorities would dim them again.
globalStyle(scoped(row, sel(nav.NavCategoryHeader)), {
  vars: {
    [config.opacity.P300]: '1',
    [config.opacity.P400]: '1',
    [config.opacity.P500]: '1',
  },
});
globalStyle(
  scoped(`${row}:not(:hover):not(:focus-within):not([data-hover=true]):not([data-selected=true])`),
  {
    backgroundColor: 'transparent',
  },
);
globalStyle(scoped(`${row}:hover`, `${row}[data-hover=true]`), {
  backgroundColor: design.Tint.Hover,
  color: design.Ink.Main,
});
globalStyle(scoped(`${row}[data-highlight=true]`), { color: design.Ink.Main });
globalStyle(scoped(`${row}[data-selected=true]`), {
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
});
globalStyle(scoped(sel(nav.NavItemContent)), {
  paddingLeft: toRem(10),
  paddingRight: toRem(8),
});
// A heading that folds its section, not a button among others.
globalStyle(
  scoped(`${sel(nav.NavCategoryHeader)} ${base(Chip)}${sel(Chip.classNames.variants.fill.Soft)}`),
  { boxShadow: 'none' },
);
globalStyle(scoped(`${sel(nav.NavCategoryHeader)} *`), {
  textTransform: 'none',
  color: design.Ink.Dim,
});

/* ── Side panels lie on the canvas ────────────────────────────────────────── */

globalStyle(scoped(sel(members.MembersDrawer), sel(thread.ThreadPane)), {
  backgroundColor: design.Surface.Canvas,
});
globalStyle(scoped(sel(members.MembersDrawerSearch)), {
  padding: `0 ${toRem(8)} ${toRem(6)}`,
});

/* ── Presence is a shape as well as a colour ──────────────────────────────── */

// Some themes' green and orange are nearly the same.
//   ● online      ◗ away (a bite out of the top left)      ○ offline
const dot = `:is(${sel(presence.AvatarPresenceBadge)}, [role=radiogroup]) [data-presence]`;
globalStyle(scoped(sel(presence.AvatarPresenceBadge)), { padding: toRem(2.5) });
globalStyle(scoped(dot), {
  width: toRem(10),
  height: toRem(10),
  minWidth: 0,
  padding: 0,
  borderRadius: '50%',
});
globalStyle(scoped(`${dot}[data-presence=unavailable]`), {
  // Masked, not painted over, so it needs no knowledge of what is behind it.
  maskImage: `radial-gradient(circle at 25% 25%, transparent ${toRem(3.6)}, #000 ${toRem(4.1)})`,
});
globalStyle(scoped(`${dot}[data-presence=offline]`), {
  backgroundColor: 'transparent',
  boxShadow: `inset 0 0 0 ${toRem(2.5)} ${design.Ink.Dim}`,
});

/* ── Messages ─────────────────────────────────────────────────────────────── */

const ROW_INSET = 8;
const ROW_INSET_PHONE = 3.5;
const ROW_PADDING = 10;
const messageRow = base(layout.MessageBase);
globalStyle(scoped(messageRow), {
  marginLeft: toRem(ROW_INSET),
  marginRight: toRem(ROW_INSET),
  padding: `${toRem(4)} ${toRem(ROW_PADDING)}`,
  borderRadius: design.Radius.Medium,
  '@media': {
    [MOBILE_MEDIA]: { marginLeft: toRem(ROW_INSET_PHONE), marginRight: toRem(ROW_INSET_PHONE) },
  },
});
globalStyle(scoped(`${messageRow}:hover`), { backgroundColor: design.Tint.MessageHover });

/*
 * A message that mentions you, or replies to you, keeps Classic's amber and its
 * bar. The bar is on the page's own edge, so the row reaches out to it and the
 * text stays in line with the messages around it:
 *
 *   │  Alice 14:09
 *   ┃▒▒Bob  14:10▒▒▒▒▒▒▒▒▒▒╮
 *   ┃▒▒@you look at this▒▒▒╯
 */
const BAR = 2;
/** Classic's is 8%, and is lost while the row is hovered. */
const MENTION_HOVER = `color-mix(in srgb, ${MENTION_AMBER} 13%, transparent)`;
const mention = sel(message.MessageReplyHighlight);
globalStyle(scoped(mention), {
  marginLeft: 0,
  paddingLeft: toRem(ROW_INSET + ROW_PADDING - BAR),
  borderTopLeftRadius: 0,
  borderBottomLeftRadius: 0,
  '@media': {
    [MOBILE_MEDIA]: { marginLeft: 0, paddingLeft: toRem(ROW_INSET_PHONE + ROW_PADDING - BAR) },
  },
});
globalStyle(scoped(`${mention}:hover`), { backgroundColor: MENTION_HOVER });
// This label covers text, so it paints the row's colour over the page's.
globalStyle(scoped(`${mention}:hover > ${base(message.MessageSenderMxId)}`), {
  backgroundColor: design.Surface.Page,
  backgroundImage: `linear-gradient(${MENTION_HOVER}, ${MENTION_HOVER})`,
});

globalStyle(scoped(sel(layout.AvatarBase)), { paddingTop: toRem(2) });
globalStyle(scoped(`${sel(layout.AvatarBase)}:hover`), { transform: 'none' });

globalStyle(scoped(sel(layout.BubbleLeftArrow), sel(layout.BubbleRightArrow)), {
  display: 'none',
});

/* ── Composer ─────────────────────────────────────────────────────────────── */

globalStyle(scoped(sel(editor.Editor)), {
  borderRadius: design.Radius.Large,
  boxShadow: `inset 0 0 0 1px ${design.Tint.Line}`,
  transition: `box-shadow ${FAST}`,
  '@media': { [MOBILE_MEDIA]: { borderRadius: design.Radius.Touch } },
});
globalStyle(scoped(`${sel(editor.Editor)}:focus-within`), {
  boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${color.Primary.Main} 60%, transparent)`,
});
globalStyle(scoped(sel(editor.EditorOptions)), { padding: toRem(6) });
// Slate writes its placeholder at a third of full strength, inline.
globalStyle(scoped('[data-slate-placeholder]'), { opacity: '1 !important' });

/* ── Signed out ───────────────────────────────────────────────────────────── */

globalStyle(scoped(`${base(Scroll)}:has(> ${sel(auth.AuthLayout)})`), {
  // AuthLayout paints its scroller #1a1a1a inline.
  backgroundColor: `${design.Surface.Canvas} !important`,
  backgroundImage: 'none !important',
});
globalStyle(scoped(sel(auth.AuthLayout)), {
  backgroundColor: 'transparent',
  backgroundImage: 'none',
});
globalStyle(scoped(sel(auth.AuthCard)), {
  border: 'none',
  borderRadius: design.Radius.Large,
  backgroundColor: design.Surface.Page,
  boxShadow: design.Shade.Float,
});
globalStyle(scoped(sel(auth.AuthHeader)), { borderBottomColor: 'transparent' });
