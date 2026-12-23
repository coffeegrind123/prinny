import { globalStyle, keyframes } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';
import { Badge } from '../../../../vendor/folds/src/components/badge/Badge.css';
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
import { FAST, design } from './PrinnyTokens.css';
import { base, scoped, sel } from './selector';

/*
 * The shell. Same columns in the same places as Classic; what changes is that
 * only the page is raised, and the rest lies flat on one canvas:
 *
 *   ┌────────────────────────────── canvas ──────────────────────────────┐
 *   │ rail │ room list      ╭──────── page ─────────╮  members           │
 *   │      │ ▓ selected row │ header (no rule)      │                    │
 *   │      │                │ timeline              │                    │
 *   │      │                │ ( composer )          │                    │
 *   │      │                ╰───────────────────────╯                    │
 *   └────────── the gutters are the resize handles, and still drag ──────┘
 */

const gutter = design.Space.Gutter;

globalStyle(PRINNY, { backgroundColor: design.Surface.Canvas });

/* ── Rail ─────────────────────────────────────────────────────────────────── */

globalStyle(scoped(sel(sidebar.Sidebar)), {
  width: toRem(64),
  borderRight: 'none',
});
globalStyle(scoped(sel(sidebar.SidebarStack)), { gap: toRem(4), padding: `${toRem(8)} 0` });

const railItem = base(sidebar.SidebarItem);
const railTile = base(sidebar.SidebarAvatar);
const activeItem = sel(sidebar.SidebarItem.classNames.variants.active.true);

// Selection is the raised tile, as in every other list; the edge marker and the
// hover nudge that point at it in Classic go.
globalStyle(scoped(`${railItem}`, `${railItem}:hover`), { transform: 'none' });
globalStyle(scoped(`${railItem}::before`, `${railItem}:hover::before`), { display: 'none' });
globalStyle(scoped(railItem), {
  width: toRem(48),
  height: toRem(48),
  minWidth: 0,
  borderRadius: design.Radius.Tile,
  transition: `background-color ${FAST}`,
});
globalStyle(scoped(`${railItem}:hover`), { backgroundColor: design.Tint.Hover });
globalStyle(scoped(`${railItem}${activeItem}`), {
  backgroundColor: design.Surface.Raised,
  boxShadow: design.Shade.Lift,
});
// Your own avatar has its presence around it.
const ownTile = `${railItem} > ${sel(presence.AvatarPresence)} > ${railTile}`;
globalStyle(scoped(`${railItem} > ${railTile}`, ownTile), {
  width: toRem(36),
  height: toRem(36),
  borderRadius: toRem(10),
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
  borderRadius: design.Radius.Tile,
  backgroundColor: design.Tint.Hover,
  alignContent: 'center',
  justifyContent: 'center',
});

/* ── Columns ──────────────────────────────────────────────────────────────── */

globalStyle(scoped(`${sel(page.PageRoot)} > ${base(Line)}`), {
  borderColor: 'transparent',
  width: gutter,
  borderLeftWidth: 0,
});

// The handle is the gutter. It shows itself only under the pointer.
globalStyle(scoped(sel(ResizeHandle)), { width: gutter, backgroundColor: 'transparent' });
const handleStates = [':hover', ':focus-visible', '[data-dragging]'];
globalStyle(scoped(...handleStates.map((s) => `${sel(ResizeHandle)}${s}`)), {
  backgroundColor: 'transparent',
  outline: 'none',
});
globalStyle(scoped(`${sel(ResizeHandle)}::before`), {
  content: '""',
  position: 'absolute',
  top: '50%',
  left: '50%',
  width: toRem(4),
  height: toRem(36),
  transform: 'translate(-50%, -50%)',
  borderRadius: config.radii.Pill,
  transition: `background-color ${FAST}`,
});
globalStyle(scoped(...handleStates.map((s) => `${sel(ResizeHandle)}${s}::before`)), {
  backgroundColor: color.Primary.Main,
});

/* ── The page is one sheet ────────────────────────────────────────────────── */

// A room draws its header outside its `Page` (Room.tsx stacks header, banners
// and page in one column), so there the column is the sheet.
const plainPage = sel(page.Page);
const headedColumn = `div:has(> ${base(page.PageHeader)}):not(${plainPage})`;
// Settings are pages inside a dialog, which is already a raised surface.
const root = `${sel(page.PageRoot)}:not(${base(Modal)} *)`;
const sheets = [`${root} ${plainPage}`, `${root} ${headedColumn}`];

globalStyle(scoped(...sheets), {
  margin: `${gutter} ${gutter} ${gutter} 0`,
  borderRadius: design.Radius.Large,
  overflow: 'hidden',
  backgroundColor: design.Surface.Page,
  boxShadow: design.Shade.Lift,
  '@media': {
    [MOBILE_MEDIA]: { margin: 0, borderRadius: 0, boxShadow: 'none' },
  },
});
// folds pads a scroller by as much as its hidden bar would take, which on a page is a
// right margin wider than the left one.
globalStyle(scoped(`${root} ${base(Scroll)}:has(> ${sel(page.PageContent)})`), { paddingRight: 0 });
globalStyle(scoped(sel(timeline.TimelineScroll)), {
  '@media': { [MOBILE_MEDIA]: { paddingRight: 0 } },
});
globalStyle(scoped(`${root} ${headedColumn} ${plainPage}`), {
  margin: 0,
  borderRadius: 0,
  boxShadow: 'none',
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
globalStyle(scoped(pageHeader), {
  paddingLeft: design.Space.Page,
  paddingRight: toRem(10),
});
globalStyle(scoped(navHeader, sel(members.MembersDrawerHeader), sel(thread.ThreadPanelHeader)), {
  // The columns start level with the sheet, not with the window.
  marginTop: gutter,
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
  boxShadow: design.Shade.Lift,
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
 * down from the sheet they share.
 */
const HAIRLINE = '--sheet-scroll';
const Hairline = keyframes({
  from: { boxShadow: 'inset 0 -1px transparent' },
  to: { boxShadow: `inset 0 -1px ${design.Tint.Line}` },
});
globalStyle(scoped(...sheets), { timelineScope: HAIRLINE });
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
  padding: `0 ${toRem(8)} ${toRem(24)}`,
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
  boxShadow: design.Shade.Lift,
  color: design.Ink.Main,
});
globalStyle(scoped(sel(nav.NavItemContent)), {
  paddingLeft: toRem(10),
  paddingRight: toRem(8),
});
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

const messageRow = base(layout.MessageBase);
globalStyle(scoped(messageRow), {
  marginLeft: toRem(8),
  marginRight: toRem(8),
  padding: `${toRem(4)} ${toRem(10)}`,
  borderRadius: design.Radius.Medium,
  '@media': { [MOBILE_MEDIA]: { marginLeft: toRem(3.5), marginRight: toRem(3.5) } },
});
globalStyle(scoped(`${messageRow}:hover`), { backgroundColor: design.Tint.MessageHover });
globalStyle(scoped(sel(message.MessageReplyHighlight)), {
  background: design.Tint.Mention,
  borderLeft: 'none',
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
