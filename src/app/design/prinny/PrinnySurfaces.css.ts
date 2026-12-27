import { globalStyle, keyframes } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';
import { Avatar } from '../../../../vendor/folds/src/components/avatar/Avatar.css';
import { Button } from '../../../../vendor/folds/src/components/button/Button.css';
import { Input } from '../../../../vendor/folds/src/components/input/Input.css';
import { Line } from '../../../../vendor/folds/src/components/line/Line.css';
import { Modal } from '../../../../vendor/folds/src/components/modal/Modal.css';
import { Chip } from '../../../../vendor/folds/src/components/chip/Chip.css';
import { Menu } from '../../../../vendor/folds/src/components/menu/Menu.css';
import { MenuItem } from '../../../../vendor/folds/src/components/menu/MenuItem.css';
import { Scroll } from '../../../../vendor/folds/src/components/scroll/Scroll.css';
import {
  PopOut,
  PopOutContainer,
} from '../../../../vendor/folds/src/components/pop-out/PopOut.css';
import * as page from '../../components/page/style.css';
import * as emoji from '../../components/emoji-board/components/styles.css';
import { SequenceCard } from '../../components/sequence-card/style.css';
import * as roomCard from '../../components/room-card/style.css';
import * as reaction from '../../components/message/Reaction.css';
import * as preview from '../../components/url-preview/UrlPreview.css';
import * as reply from '../../components/message/Reply.css';
import * as editor from '../../components/editor/Editor.css';
import * as poll from '../../components/message/content/PollContent.css';
import { Attachment, AttachmentBox } from '../../components/message/attachment/Attachment.css';
import { UploadCard } from '../../components/upload-card/UploadCard.css';
import { UrlPreview } from '../../components/url-preview/UrlPreview.css';
import * as html from '../../styles/CustomHtml.css';
import * as call from '../../features/call/styles.css';
import { ChangelogContent } from '../../features/changelog/Changelog.css';
import { ItemDraggableTarget } from '../../features/lobby/DnD.css';
import * as roomHeader from '../../features/room/RoomViewHeader.css';
import * as lobbyRoom from '../../features/lobby/RoomItem.css';
import * as lobbySpace from '../../features/lobby/SpaceItem.css';
import { UnverifiedBanner } from '../../features/device-verification-gate/UnverifiedBanner.css';
import * as settings from '../../features/settings/styles.css';
import * as roomRows from '../../features/common-settings/styles.css';
import * as roomSettingsRows from '../../features/room-settings/styles.css';
import * as options from '../../features/room/message/styles.css';
import * as auth from '../../pages/auth/styles.css';
import { MOBILE_MEDIA } from '../scope';
import { FAST, design } from './PrinnyTokens.css';
import { base, scoped, sel } from './selector';

/** Forms stop here; everything else uses the whole page. */
const FORM_WIDTH = toRem(640);

const menu = base(Menu);

/* ── Pages start on the left edge that messages start on ──────────────────── */

const header = base(page.PageHeader);

// Pages centre their title between two equal spacers, the first of which holds
// Back on phones. Closing the spacers leaves Back, then the title.
const titleRow = `${header} > div:has(> :last-child:empty)`;
globalStyle(scoped(`${titleRow} > :first-child`), { flex: '0 0 auto' });
globalStyle(scoped(`${titleRow} > :first-child:empty`), { display: 'none' });
globalStyle(scoped(`${titleRow} > :last-child:empty`), { flex: '1 1 0' });
globalStyle(scoped(`${titleRow} > :nth-child(2) > svg`), { display: 'none' });

globalStyle(scoped(sel(page.PageContent)), {
  padding: `${toRem(8)} ${design.Space.Page} ${toRem(56)}`,
});
globalStyle(scoped(sel(page.PageContentCenter)), { maxWidth: 'none', margin: 0 });

// The big centred icon-and-title becomes the page's title line.
const hero = sel(page.PageHeroSection);
const inPage = `${sel(page.PageContent)} ${hero}`;
globalStyle(scoped(inPage), {
  maxWidth: FORM_WIDTH,
  margin: 0,
  padding: `${toRem(10)} 0 ${toRem(12)}`,
  vars: { [config.fontSize.H2]: config.fontSize.H3, [config.lineHeight.H2]: config.lineHeight.H3 },
});
globalStyle(scoped(`${inPage} [data-page-hero]`), { alignItems: 'flex-start', gap: toRem(2) });
globalStyle(scoped(`${inPage} [data-page-hero] > *`), { textAlign: 'left' });
globalStyle(scoped(`${inPage} div:has(+ [data-page-hero])`), { alignItems: 'flex-start' });
// An icon there only repeats the title; a space's picture does not.
globalStyle(scoped(`${inPage} div:has(+ [data-page-hero]):has(> svg)`), { display: 'none' });
globalStyle(scoped(`${inPage} div:has(> [data-page-hero])`), { gap: toRem(12) });

globalStyle(scoped(sel(page.PageHeaderTitle)), {
  '@media': { [MOBILE_MEDIA]: { display: 'block' } },
});
// The header names the page on phones, so the hero below does not repeat it.
globalStyle(
  scoped(
    `${sel(page.Page)}:has(${sel(page.PageHeaderTitle)}) ${hero} [data-page-hero] > :first-child`,
  ),
  { '@media': { [MOBILE_MEDIA]: { display: 'none' } } },
);

// Without its title, what is left of it is only space.
globalStyle(scoped(`${sel(page.Page)}:has(${sel(page.PageHeaderTitle)}) ${inPage}`), {
  '@media': { [MOBILE_MEDIA]: { padding: 0 } },
});

globalStyle(scoped(sel(ChangelogContent)), {
  maxWidth: 'none',
  margin: 0,
  padding: `${toRem(18)} ${design.Space.Page} ${toRem(56)}`,
});

// Explore centres its one button between the title and the cards.
globalStyle(scoped(`${hero} + div > div:first-child:has(> ${base(Button)})`), {
  alignItems: 'flex-start',
});

/* ── The room name starts on the same line as message text ────────────────── */

globalStyle(scoped(sel(roomHeader.HeaderAvatar)), {
  '@media': { 'screen and (min-width: 751px)': { width: toRem(40), height: toRem(40) } },
});

// The topic is a button under the name. The header has no room for 44px of it; 24 is the least.
globalStyle(scoped(sel(roomHeader.HeaderTopic)), {
  '@media': { [MOBILE_MEDIA]: { marginTop: toRem(-2), padding: `${toRem(2)} 0` } },
});

/* ── Choices: a ring marks the picked one, not a wash of accent ───────────── */

const choice = `button${base(SequenceCard)}`;
globalStyle(scoped(choice), { borderRadius: `${design.Radius.Medium} !important` });
globalStyle(scoped(`${choice}[aria-pressed=true]`), {
  backgroundColor: design.Surface.Inset,
  color: design.Ink.Main,
  boxShadow: `inset 0 0 0 1.5px ${color.Primary.Main}`,
});

/* ── Lobby: a header line, then plain rows ────────────────────────────────── */

const lobbyHero = `${inPage}:has(${base(Avatar)})`;
globalStyle(scoped(lobbyHero), {
  vars: { [config.fontSize.H2]: config.fontSize.H1, [config.lineHeight.H2]: config.lineHeight.H1 },
});
globalStyle(scoped(`${lobbyHero} div:has(> [data-page-hero])`), {
  flexDirection: 'row',
  alignItems: 'center',
  gap: toRem(20),
});
globalStyle(scoped(`${lobbyHero} ${base(Avatar)}`), {
  width: toRem(72),
  height: toRem(72),
  '@media': { [MOBILE_MEDIA]: { width: toRem(62.6), height: toRem(62.6) } },
});

globalStyle(scoped(sel(lobbyRoom.RoomItemCard)), {
  backgroundColor: 'transparent',
  padding: toRem(10),
  marginInline: toRem(-10),
  borderRadius: design.Radius.Medium,
  transition: `background-color ${FAST}`,
});
globalStyle(scoped(`${sel(lobbyRoom.RoomItemCard)}:hover`), {
  backgroundColor: design.Tint.Hover,
});
// The drag handle covers the row's picture. In the gutter, and only when the
// row is pointed at, it covers nothing.
globalStyle(scoped(sel(ItemDraggableTarget)), {
  left: toRem(-8),
  backgroundColor: 'transparent',
  opacity: 0,
  transition: `opacity ${FAST}`,
});
globalStyle(
  scoped(`:hover > div > ${sel(ItemDraggableTarget)}`, `:hover > ${sel(ItemDraggableTarget)}`),
  { opacity: 1 },
);
globalStyle(scoped(base(lobbySpace.SpaceItemCard)), { borderBottomColor: 'transparent' });

/* ── Grouped lists and cards ──────────────────────────────────────────────── */

globalStyle(scoped(base(SequenceCard)), { borderColor: design.Tint.Line });
globalStyle(scoped(sel(roomCard.CardGrid)), {
  gridTemplateColumns: `repeat(auto-fill, minmax(${toRem(260)}, 1fr))`,
  gap: toRem(12),
});
globalStyle(scoped(sel(roomCard.RoomCardBase)), { padding: toRem(16) });

/* ── Inside messages ──────────────────────────────────────────────────────── */

globalStyle(scoped(sel(html.CodeBlock)), {
  borderWidth: 1,
  borderColor: design.Tint.Line,
  borderRadius: design.Radius.Medium,
  backgroundColor: design.Surface.Inset,
});
globalStyle(scoped(sel(html.CodeBlockHeader)), {
  backgroundColor: 'transparent',
  borderBottomWidth: 0,
  // The message around it is at 90% already, which dim ink alone has no room for.
  color: `color-mix(in srgb, ${design.Ink.Dim} 80%, ${design.Ink.Main})`,
});
// An inset box, like code, with Classic's coloured bar.
globalStyle(scoped(sel(preview.UrlPreview)), {
  borderStyle: 'solid',
  borderWidth: '1px 1px 1px 4px',
  borderColor: `${design.Tint.Line} ${design.Tint.Line} ${design.Tint.Line} ${color.Success.Main}`,
  borderRadius: design.Radius.Medium,
  backgroundColor: design.Surface.Inset,
});
globalStyle(scoped(sel(html.Code)), { borderWidth: 0, borderRadius: toRem(6) });

globalStyle(scoped(sel(reaction.Reaction)), {
  height: toRem(28),
  padding: `0 ${toRem(9)}`,
  borderRadius: design.Radius.Small,
  boxShadow: `inset 0 0 0 1px ${design.Tint.Line}`,
  '@media': { [MOBILE_MEDIA]: { height: toRem(31.3), minWidth: toRem(41.7) } },
});
globalStyle(scoped(`${sel(reaction.Reaction)}[aria-pressed=true]`), {
  boxShadow: `inset 0 0 0 1.5px ${color.Primary.Main}`,
});

globalStyle(scoped(sel(poll.PollOption)), {
  padding: `${toRem(8)} ${toRem(12)}`,
  borderColor: design.Tint.Line,
  borderRadius: design.Radius.Small,
});
globalStyle(scoped(sel(poll.PollOptionBar)), {
  backgroundColor: `color-mix(in srgb, ${color.Primary.Main} 20%, transparent)`,
});

globalStyle(scoped(base(Attachment), sel(AttachmentBox), sel(UrlPreview)), {
  borderRadius: design.Radius.Medium,
});

globalStyle(scoped(`:has(> ${sel(reply.Reply)})`, sel(reply.ReplyContent)), {
  minWidth: 0,
  // The message column aligns its children to the start, so without a cap a
  // long quote makes this row as wide as its text.
  maxWidth: '100%',
});
globalStyle(scoped(sel(reply.Reply)), {
  overflow: 'hidden',
  fontSize: config.fontSize.T200,
  vars: { [config.fontSize.T300]: config.fontSize.T200 },
});

// With Formatting in the + menu everything fits on one line on a phone.
globalStyle(scoped(sel(editor.EditorTextareaScroll)), {
  '@media': { [MOBILE_MEDIA]: { minWidth: toRem(96) } },
});

globalStyle(scoped(sel(html.highlightText)), {
  backgroundColor: `color-mix(in srgb, ${color.Primary.Main} 38%, transparent)`,
  color: 'inherit',
  borderRadius: toRem(4),
});

// Room kept beside the name for the hover bar, which phones do not have.
globalStyle(scoped(sel(options.MessageHeaderOptionsSpace)), {
  '@media': { [MOBILE_MEDIA]: { paddingRight: 0 } },
});

// The bar that floats over a hovered message.
globalStyle(scoped(`${sel(options.MessageOptionsBase)} ${menu}`), {
  borderRadius: design.Radius.Medium,
  animation: 'none',
});

/* ── Uploads sit inside the composer's corner ─────────────────────────────── */

globalStyle(scoped(base(UploadCard)), {
  borderColor: design.Tint.Line,
  borderRadius: design.Radius.Medium,
});

/* ── Emoji board ──────────────────────────────────────────────────────────── */

globalStyle(scoped(sel(emoji.Base)), {
  vars: {
    [color.Surface.Container]: design.Surface.Raised,
    [color.Surface.ContainerLine]: design.Tint.Line,
  },
  backgroundColor: design.Surface.Raised,
  border: 'none',
  borderRadius: design.Radius.Large,
  boxShadow: design.Shade.Float,
});
/*
 *   ╭ [Emoji│Sticker│GIF]      ☺ ╮      on phones the groups are a row
 *   │ ( search                 ) │      between the search and the emoji
 *   │ ◷  Recent                  │
 *   │ ☺  👍 🔥 😂                │
 *   ╰────────────────────────────╯
 */
const boardBase = sel(emoji.Base);
const boardTop = `${boardBase} ${sel(emoji.Header)}`;
const boardGroups = `${boardBase} > ${sel(emoji.Sidebar)}`;
globalStyle(scoped(boardBase), {
  display: 'grid',
  maxWidth: toRem(434),
  gridTemplate: `
    "top top" auto
    "groups list" minmax(0, 1fr)
    "preview preview" auto / auto minmax(0, 1fr)`,
  '@media': {
    [MOBILE_MEDIA]: {
      gridTemplate: `
        "top" auto
        "groups" auto
        "list" minmax(0, 1fr)
        "preview" auto / minmax(0, 1fr)`,
    },
  },
});
// The column that stacks the search over the list steps aside for the grid.
globalStyle(scoped(`${boardBase} > :first-child`), { display: 'contents' });
globalStyle(scoped(`${boardBase} > :first-child > *`), { gridArea: 'list', minWidth: 0 });
globalStyle(scoped(`${boardBase} > ${base(Line)}`), { display: 'none' });
// EmojiBoard counts its columns from the list's whole width.
globalStyle(scoped(`${boardBase} ${base(Scroll)}:has(${sel(emoji.EmojiItemRow)})`), {
  paddingRight: 0,
});
// The magnifier leads, as in every other search field.
const pickerTop = `${boardBase} ${sel(emoji.PickerToolbar)}`;
globalStyle(
  scoped(
    `${boardTop} ${base(Input)} > svg:last-child`,
    `${pickerTop} ${base(Input)} > svg:last-child`,
  ),
  { order: -1 },
);
// GIF and Mashup have their field in the list, and it lands where the others' is.
globalStyle(scoped(pickerTop), { padding: `${toRem(2)} ${toRem(6)} ${toRem(6)}` });
globalStyle(scoped(boardTop), {
  gridArea: 'top',
  position: 'relative',
  padding: toRem(6),
});
globalStyle(scoped(`${boardBase} ${sel(emoji.Preview)}`), {
  gridArea: 'preview',
  minHeight: 0,
  margin: `0 ${toRem(6)} ${toRem(6)}`,
  padding: `${toRem(4)} ${toRem(8)}`,
  // It names what the pointer is on, and a finger points at nothing.
  '@media': { [MOBILE_MEDIA]: { display: 'none' } },
});
globalStyle(scoped(`${sel(emoji.Preview)} p`), {
  fontSize: config.fontSize.T200,
  lineHeight: config.lineHeight.T200,
});
globalStyle(scoped(sel(emoji.PreviewEmoji), sel(emoji.PreviewImg)), {
  width: toRem(24),
  height: toRem(24),
  fontSize: toRem(22),
  lineHeight: toRem(24),
});
// The skin tone button sits in the corner while there are tabs to share that line with.
globalStyle(scoped(`${boardTop}:has([role=radiogroup]) button[title='Skin tone']`), {
  position: 'absolute',
  top: toRem(8),
  right: toRem(6),
  width: toRem(36),
  height: toRem(36),
  backgroundColor: 'transparent',
});
globalStyle(scoped(boardGroups), {
  gridArea: 'groups',
  width: toRem(48),
  backgroundColor: 'transparent',
  '@media': { [MOBILE_MEDIA]: { width: '100%' } },
});
globalStyle(scoped(`${boardGroups} > *`), {
  '@media': { [MOBILE_MEDIA]: { overflowX: 'auto', overflowY: 'hidden' } },
});
globalStyle(scoped(`${boardGroups} ${sel(emoji.SidebarContent)}`), {
  padding: `${toRem(2)} 0`,
  gap: 0,
  '@media': { [MOBILE_MEDIA]: { flexDirection: 'row', padding: `0 ${toRem(4)}` } },
});
globalStyle(scoped(`${boardGroups} ${sel(emoji.SidebarStack)}`), {
  gap: 0,
  backgroundColor: 'transparent',
  '@media': {
    [MOBILE_MEDIA]: {
      width: 'auto',
      flexDirection: 'row',
      position: 'static !important' as 'static',
    },
  },
});
globalStyle(scoped(`${boardGroups} ${sel(emoji.SidebarDivider)}`), { display: 'none' });
globalStyle(scoped(`${boardGroups} button`), {
  width: toRem(36),
  height: toRem(36),
  borderRadius: design.Radius.Small,
});
globalStyle(scoped(`${boardGroups} button > svg`), { width: toRem(20), height: toRem(20) });

globalStyle(scoped(sel(emoji.EmojiGroupLabelRow)), {
  justifyContent: 'flex-start',
  padding: `${toRem(8)} ${toRem(8)} ${toRem(4)}`,
  backgroundColor: design.Surface.Raised,
});
globalStyle(scoped(sel(emoji.EmojiGroupLabel), sel(emoji.EmojiGroupLabelButton)), {
  margin: 0,
  padding: `0 ${toRem(4)}`,
  backgroundColor: 'transparent',
  color: design.Ink.Dim,
  fontSize: config.fontSize.T200,
  lineHeight: config.lineHeight.T200,
  letterSpacing: 'normal',
  textTransform: 'none',
});
globalStyle(scoped(`${sel(emoji.EmojiItemRow)} > *`), { justifyContent: 'flex-start' });
// As wide as EMOJI_ITEM_REM in EmojiBoard says, which counts the columns.
const emojiCell = `${boardBase} [data-emoji-type=emoji]`;
const customCell = `${boardBase} [data-emoji-type=customEmoji]`;
globalStyle(scoped(emojiCell, customCell), {
  width: toRem(40),
  height: toRem(40),
  fontSize: toRem(24),
  lineHeight: toRem(24),
});
globalStyle(scoped(`${customCell} img`), { width: toRem(26), height: toRem(26) });

/* ── Calls ────────────────────────────────────────────────────────────────── */

globalStyle(scoped(sel(call.ControlGroup)), {
  borderRadius: design.Radius.Large,
  backgroundColor: design.Surface.Inset,
});
globalStyle(scoped(sel(call.EndButton)), { borderRadius: `${design.Radius.Large} !important` });

/* ── Banners ──────────────────────────────────────────────────────────────── */

globalStyle(scoped(sel(UnverifiedBanner)), { borderBottom: 'none' });

/* ── Sign-in ──────────────────────────────────────────────────────────────── */

globalStyle(scoped(sel(auth.AuthCard)), {
  '@media': {
    [MOBILE_MEDIA]: { boxShadow: 'none', borderRadius: 0, backgroundColor: 'transparent' },
  },
});

/* ── Action menus ─────────────────────────────────────────────────────────── */

// Every action menu caps itself at 160px inline, which cuts "Media Previews"
// short at this text size.
const CLASSIC_MENU_CAP = '[style*="max-width: 10rem"]';
globalStyle(scoped(`${menu}${CLASSIC_MENU_CAP}`), {
  maxWidth: `${toRem(248)} !important`,
  minWidth: toRem(220),
});
// Delete and Report are folds Buttons drawn as rows; see PrinnyComponents for
// why the icon leads.
const menuButton = `${menu} ${base(Button)}[role=menuitem]`;
const buttonRow = `${menu} ${base(Button)}[data-ui-after=true]:not([data-ui-before=true])${sel(Button.classNames.variants.size['300'])}`;
globalStyle(scoped(`${menu}${CLASSIC_MENU_CAP} ${base(Button)}`, menuButton), {
  height: toRem(36),
  gap: toRem(10),
  padding: `0 ${toRem(10)}`,
  borderRadius: design.Radius.Medium,
  fontWeight: config.fontWeight.W400,
  backgroundColor: 'transparent',
  boxShadow: 'none',
  '@media': { [MOBILE_MEDIA]: { height: toRem(41.7) } },
});
globalStyle(scoped(`${menu}${CLASSIC_MENU_CAP} ${base(Button)}:hover`, `${menuButton}:hover`), {
  backgroundColor: design.Tint.Hover,
});
globalStyle(scoped(`${buttonRow} > svg:last-child`), { order: -1, margin: 0 });
// Invite is tinted as the primary action; one tinted row among many reads as
// selected.
globalStyle(
  scoped(
    `${menu}${CLASSIC_MENU_CAP} ${base(MenuItem)}${sel(MenuItem.classNames.variants.variant.Primary)}`,
  ),
  { color: design.Ink.Main },
);

/* ── On phones, menus and boards come up from the bottom ──────────────────── */

const SheetUp = keyframes({ from: { transform: 'translateY(100%)' } });
const ScrimIn = keyframes({ from: { backgroundColor: 'transparent' } });

const board = sel(emoji.Base);
const sheetHost = `${sel(PopOut)}:has(> ${sel(PopOutContainer)} > ${menu}, > ${sel(PopOutContainer)} > ${board})`;
const sheetBox = `${sheetHost} > ${sel(PopOutContainer)}`;

globalStyle(scoped(sheetHost), {
  '@media': {
    [MOBILE_MEDIA]: {
      backgroundColor: color.Other.Overlay,
      animation: `${ScrimIn} 130ms`,
    },
  },
});
globalStyle(scoped(sheetBox), {
  '@media': {
    [MOBILE_MEDIA]: {
      // PopOut writes the anchor's position inline.
      top: 'auto !important',
      right: '0 !important',
      bottom: '0 !important',
      left: '0 !important',
      width: '100%',
    },
  },
});
globalStyle(scoped(`${sheetBox} > ${menu}`, `${sheetBox} > ${board}`), {
  '@media': {
    [MOBILE_MEDIA]: {
      width: '100% !important',
      maxWidth: 'none !important',
      maxHeight: '84dvh',
      overflowY: 'auto',
      borderRadius: `${design.Radius.Touch} ${design.Radius.Touch} 0 0`,
      paddingBottom: `calc(${toRem(8)} + env(safe-area-inset-bottom))`,
      animation: `${SheetUp} 220ms cubic-bezier(0.2, 0.8, 0.2, 1)`,
    },
  },
});
// The handle that says a sheet can be dismissed.
globalStyle(scoped(`${sheetBox} > ${menu}::before`), {
  '@media': {
    [MOBILE_MEDIA]: {
      content: '""',
      display: 'block',
      flexShrink: 0,
      width: toRem(36),
      height: toRem(4),
      margin: `${toRem(8)} auto`,
      borderRadius: config.radii.Pill,
      backgroundColor: design.Tint.Press,
    },
  },
});

/* ── Settings: a wide dialog, flat rows ───────────────────────────────────── */

const dialog = `${base(Modal)}:has(> * > ${sel(page.PageRoot)}, > ${sel(page.PageRoot)})`;

globalStyle(scoped(dialog), {
  vars: { [config.size.ModalWidth500]: toRem(1000), [config.size.ModalHeight500]: toRem(860) },
  maxHeight: `min(${toRem(860)}, calc(100dvh - ${toRem(48)}))`,
  maxWidth: `min(${toRem(1000)}, calc(100vw - ${toRem(48)}))`,
});
globalStyle(scoped(`${dialog} ${base(page.PageNav)}`), {
  width: toRem(256),
  '@media': { [MOBILE_MEDIA]: { width: '100%' } },
});
globalStyle(scoped(`${dialog} ${header}`), {
  paddingLeft: toRem(28),
  '@media': { [MOBILE_MEDIA]: { paddingLeft: toRem(4) } },
});
globalStyle(scoped(`${dialog} ${header} h2`), {
  fontSize: config.fontSize.H2,
  lineHeight: config.lineHeight.H2,
});
globalStyle(scoped(`${dialog} ${sel(page.PageContent)}`), {
  padding: `0 ${toRem(28)} ${toRem(48)}`,
  '@media': { [MOBILE_MEDIA]: { padding: `${toRem(4)} ${toRem(14)} ${toRem(40)}` } },
});

// Rows are ruled off, not boxed: a page of thirty cards has thirty outlines.
const rows = [
  sel(settings.SequenceCardStyle),
  sel(roomRows.SequenceCardStyle),
  sel(roomSettingsRows.SequenceCardStyle),
];
const anyRow = `:is(${rows.join(', ')})`;
const settingRow = `${dialog} ${anyRow}`;
globalStyle(scoped(`${dialog} *:has(> ${anyRow})`), { gap: 0 });
// The last row's own padding is part of the space between two sections.
globalStyle(scoped(`${dialog} ${sel(page.PageContent)} > div`), { gap: toRem(20) });
globalStyle(scoped(settingRow), {
  padding: `${toRem(12)} 0`,
  borderRadius: '0 !important',
  backgroundColor: 'transparent',
  borderStyle: 'solid',
  borderWidth: '1px 0 0',
  borderColor: design.Tint.Line,
});
globalStyle(scoped(`${dialog} :not(${anyRow}) + ${anyRow}`, `${settingRow}:first-child`), {
  borderTopWidth: 0,
});
globalStyle(scoped(`${settingRow}[data-dependent]`), { marginLeft: toRem(18) });
// Dim ink is as faint as text may be, so folds' opacity for quiet text does not come on top.
globalStyle(scoped(`${settingRow}[data-disabled]`), {
  color: design.Ink.Dim,
  vars: { [config.opacity.P300]: '1', [config.opacity.P400]: '1' },
});
globalStyle(scoped(`${dialog} h3`), {
  opacity: 1,
  fontSize: config.fontSize.T200,
  lineHeight: config.lineHeight.T200,
  color: design.Ink.Dim,
});

globalStyle(scoped(`${dialog} ${base(MenuItem)}[aria-pressed=true]`), {
  backgroundColor: design.Surface.Raised,
});

/* ── Segments: one inset track, the picked part raised ────────────────────── */

const segment = `[role=radiogroup] > ${base(Chip)}[role=radio]`;
globalStyle(scoped(`[role=radiogroup]:has(> ${base(Chip)}[role=radio])`), {
  width: 'fit-content',
  maxWidth: '100%',
  overflowX: 'auto',
  gap: 0,
  padding: toRem(4),
  borderRadius: design.Radius.Medium,
  backgroundColor: design.Surface.Inset,
  boxShadow: `inset 0 0 0 1px ${design.Tint.Line}`,
});
globalStyle(scoped(segment), {
  position: 'relative',
  flexShrink: 0,
  padding: `0 ${toRem(12)}`,
  backgroundColor: 'transparent',
  boxShadow: 'none',
  color: design.Ink.Dim,
});
// The part is as tall as the track's inside; a tap counts on the whole track.
globalStyle(scoped(`${segment}::after`), {
  '@media': {
    [MOBILE_MEDIA]: { content: '""', position: 'absolute', inset: `${toRem(-4)} 0` },
  },
});
globalStyle(scoped(`${segment}:hover`), { color: design.Ink.Main });
globalStyle(scoped(`${segment}[aria-checked=true]`), {
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
  boxShadow: design.Shade.Edge,
});
