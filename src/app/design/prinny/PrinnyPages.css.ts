import { globalStyle } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';
import { Avatar } from '../../../../vendor/folds/src/components/avatar/Avatar.css';
import { Button } from '../../../../vendor/folds/src/components/button/Button.css';
import { Chip } from '../../../../vendor/folds/src/components/chip/Chip.css';
import { IconButton } from '../../../../vendor/folds/src/components/icon-button/IconButton.css';
import { Input } from '../../../../vendor/folds/src/components/input/Input.css';
import { Header } from '../../../../vendor/folds/src/components/header/Header.css';
import { Line } from '../../../../vendor/folds/src/components/line/Line.css';
import { Menu } from '../../../../vendor/folds/src/components/menu/Menu.css';
import { MenuItem } from '../../../../vendor/folds/src/components/menu/MenuItem.css';
import { Text } from '../../../../vendor/folds/src/components/text/Text.css';
import * as editor from '../../components/editor/Editor.css';
import * as page from '../../components/page/style.css';
import { SequenceCard } from '../../components/sequence-card/style.css';
import * as roomCard from '../../components/room-card/style.css';
import * as call from '../../features/call/styles.css';
import * as lobbyRoom from '../../features/lobby/RoomItem.css';
import * as lobbySpace from '../../features/lobby/SpaceItem.css';
import * as members from '../../features/room/MembersDrawer.css';
import * as person from '../../components/user-profile/styles.css';
import * as search from '../../features/search/Search.css';
import * as thread from '../../features/room/thread/ThreadPanel.css';
import * as auth from '../../pages/auth/styles.css';
import * as gallery from '../../features/room/gallery/RoomGallery.css';
import { MOBILE_MEDIA } from '../scope';
import { FAST, design } from './PrinnyTokens.css';
import { base, scoped, sel } from './selector';

/*
 * The pages beside the conversation: lobby, search, explore, inbox, the create
 * forms and the gallery. Lists are flat rows, forms are fields and ruled
 * options, and a page has one accent button at most.
 */

const DESKTOP_MEDIA = 'screen and (min-width: 751px)';
const CONTROL = toRem(36);
const CONTROL_TOUCH = toRem(38.3);

const card = base(SequenceCard);
const chip = base(Chip);
const button = base(Button);
const small = { fontSize: config.fontSize.T200, lineHeight: config.lineHeight.T200 };
const textSize = (size: keyof typeof Text.classNames.variants.size) =>
  sel(Text.classNames.variants.size[size]);

/** Still read out, no longer drawn. */
const spokenOnly = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
} as const;

/* ── What a page says once ────────────────────────────────────────────────── */

// A field with a magnifier in it and a row of filters need no heading over them.
globalStyle(scoped('[data-quiet-label]'), spokenOnly);

// A sentence under the title says what the title did. An empty page's says what
// to do, a space's is its topic, and the spam card's is a warning.
const titled = `${sel(page.PageContent)} ${sel(page.PageHeroSection)}:not(:has(${base(Avatar)})):not(${sel(page.PageHeroEmpty)} *):not(${card} *)`;
globalStyle(scoped(`${titled} [data-page-hero] > :nth-child(2)`), { display: 'none' });

/* ── Filters: the raised one is on, so it needs no check ──────────────────── */

const filters = '[data-filters]';
globalStyle(scoped(`${filters} > ${chip}`), {
  backgroundColor: design.Surface.Inset,
  color: design.Ink.Dim,
  boxShadow: design.Shade.Edge,
});
globalStyle(scoped(`${filters} > ${chip}:hover`), { color: design.Ink.Main });
globalStyle(scoped(`${filters} > ${chip}[aria-pressed=true]`), {
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
});
globalStyle(
  scoped(`${filters} > ${chip}[aria-pressed=true] > svg:first-child`, `${filters} > ${base(Line)}`),
  { display: 'none' },
);
// The sort order leads with its arrows, as every other icon leads its label.
const sortChips = [filters, sel(members.DrawerGroup)].map(
  (row) => `${row} ${chip}[data-ui-after=true][aria-haspopup=menu]:not([data-ui-before=true])`,
);
globalStyle(scoped(...sortChips.map((control) => `${control} > svg:last-child`)), { order: -1 });
globalStyle(scoped(`${sel(members.DrawerGroup)} ${chip}`), {
  color: design.Ink.Dim,
  backgroundColor: 'transparent',
  boxShadow: 'none',
});
globalStyle(scoped(`${sel(members.DrawerGroup)} p[title$=Members]`), {
  textTransform: 'lowercase',
});

/* ── Results: messages under the room they are in, flat like the timeline ─── */

const results = '[data-result-group]';
globalStyle(scoped(results), { gap: toRem(4) });
globalStyle(scoped(`${results} > header`), { height: 'auto', minHeight: toRem(28), padding: 0 });
globalStyle(scoped(`${results} > header ${textSize('H4')}`), {
  fontSize: config.fontSize.T300,
  lineHeight: config.lineHeight.T300,
});
globalStyle(scoped(`${results} ${card}`), {
  marginInline: toRem(-10),
  padding: `${toRem(4)} ${toRem(10)} !important`,
  border: 'none',
  borderRadius: `${design.Radius.Medium} !important`,
  backgroundColor: 'transparent',
  transition: `background-color ${FAST}`,
});
globalStyle(scoped(`${results} ${card}:hover`), { backgroundColor: design.Tint.MessageHover });

const summary = '[data-results-summary]';
globalStyle(scoped(`${summary} p`), {
  ...small,
  fontWeight: config.fontWeight.W400,
  color: design.Ink.Dim,
  opacity: 1,
});
globalStyle(scoped(`${summary} > ${base(Line)}`), { display: 'none' });

/* ── Invites ──────────────────────────────────────────────────────────────── */

const invite = '[data-invite]';
const community = sel(roomCard.RoomCardBase);
globalStyle(scoped(invite), {
  padding: `${toRem(12)} ${toRem(16)} !important`,
  borderRadius: `${design.Radius.Large} !important`,
  border: `1px solid ${design.Tint.Line}`,
});
globalStyle(scoped(`${invite} ${base(Avatar)}`), { width: toRem(40), height: toRem(40) });
globalStyle(scoped(`${invite} ${button} > *`, `${community} ${button} > *`), {
  fontSize: config.fontSize.T300,
  lineHeight: config.lineHeight.T300,
});
globalStyle(scoped(`${invite} ${button}`), {
  height: CONTROL,
  padding: `0 ${toRem(14)}`,
  borderRadius: design.Radius.Medium,
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});

/* ── Lobby: a row is the button that opens its room ───────────────────────── */

const roomRow = sel(lobbyRoom.RoomItemCard);
globalStyle(scoped(`${roomRow} ${textSize('H5')}`), {
  fontSize: config.fontSize.T300,
  lineHeight: config.lineHeight.T300,
  fontWeight: config.fontWeight.W500,
});
globalStyle(scoped(`${roomRow} [data-count]`), { textTransform: 'lowercase' });
const openRoom = `${roomRow} ${chip}[aria-label='Open Room']`;
globalStyle(scoped(openRoom), {
  position: 'static',
  width: 0,
  minWidth: 0,
  padding: 0,
  boxShadow: 'none',
});
globalStyle(scoped(`${openRoom} > svg`), { display: 'none' });
globalStyle(scoped(`${openRoom}::after`), {
  content: '""',
  position: 'absolute',
  inset: 0,
  width: 'auto',
  height: 'auto',
  transform: 'none',
  borderRadius: design.Radius.Medium,
});
globalStyle(scoped(`${openRoom}:focus-visible`), { outline: 'none' });
globalStyle(scoped(`${openRoom}:focus-visible::after`), {
  outline: `2px solid ${color.Primary.Main}`,
  outlineOffset: toRem(-2),
});
// What does something else stays above the row's own button.
globalStyle(
  scoped(
    `${roomRow} ${sel(lobbyRoom.RoomProfileTopic)}`,
    `${roomRow} button:not([aria-label='Open Room'])`,
  ),
  { position: 'relative', zIndex: 2 },
);

// A section is headed by its name, as in the room list; the picture is in the rail.
const section = base(lobbySpace.SpaceItemCard);
const heading = sel(lobbySpace.HeaderChip);
globalStyle(scoped(section), { paddingTop: toRem(8) });
globalStyle(scoped(`${section} ${heading}`), {
  padding: 0,
  backgroundColor: 'transparent',
  boxShadow: 'none',
});
globalStyle(scoped(`${section} ${heading}[data-ui-before=true] > ${base(Avatar)}`), {
  display: 'none',
});
globalStyle(scoped(`${section} ${chip}:not(${heading})`), {
  height: CONTROL,
  padding: `0 ${toRem(14)}`,
  borderRadius: design.Radius.Medium,
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
  boxShadow: design.Shade.Edge,
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});
globalStyle(scoped(`${section} ${chip}:not(${heading}):hover`), {
  backgroundColor: color.Secondary.ContainerHover,
});
globalStyle(scoped(`${section}:not(:has(${base(Avatar)})) ${chip}:not(${heading}) > svg`), {
  display: 'none',
});
// Inside a section there is one thing to add, so a plus says it.
const addToSection = `${section}:has(${heading} > ${base(Avatar)}) ${chip}[aria-haspopup=menu]:not(${heading})`;
globalStyle(scoped(addToSection), {
  position: 'relative',
  width: CONTROL,
  padding: 0,
  justifyContent: 'center',
  backgroundColor: 'transparent',
  color: design.Ink.Dim,
});
globalStyle(scoped(`${addToSection} > :not(svg)`), spokenOnly);
globalStyle(scoped(`${addToSection} > svg`), { width: toRem(18), height: toRem(18) });

/* ── Explore ──────────────────────────────────────────────────────────────── */

// The page has a title line and nothing on its right end but this.
const browse = '[data-browse-servers]';
globalStyle(scoped(`${browse} > p`), { display: 'none' });
globalStyle(scoped(browse), { alignItems: 'flex-start' });
globalStyle(scoped(`${browse} > ${button}`), {
  backgroundColor: design.Surface.Raised,
  color: design.Ink.Main,
  boxShadow: design.Shade.Edge,
  '@media': {
    [DESKTOP_MEDIA]: {
      position: 'absolute',
      top: toRem(11),
      right: design.Space.Page,
    },
  },
});
globalStyle(scoped(`${browse} > ${button}:hover`), {
  backgroundColor: color.Secondary.ContainerHover,
});
globalStyle(scoped(`${sel(page.PageContent)}:has(${browse})`), { position: 'relative' });
globalStyle(scoped(`:has(> ${browse})`), {
  '@media': { [DESKTOP_MEDIA]: { gap: toRem(28) } },
});
globalStyle(scoped(browse), { '@media': { [DESKTOP_MEDIA]: { height: 0 } } });

// Adding a server is one more row of the list it adds to.
globalStyle(scoped(`${sel(page.PageNavContent)} ${button}[data-add-server]`), {
  height: CONTROL,
  padding: `0 ${toRem(10)}`,
  justifyContent: 'flex-start',
  borderRadius: design.Radius.Medium,
  backgroundColor: 'transparent',
  color: design.Ink.Dim,
  boxShadow: 'none',
  '@media': { [MOBILE_MEDIA]: { height: toRem(41.7) } },
});
globalStyle(scoped(`${sel(page.PageNavContent)} ${button}[data-add-server]:hover`), {
  backgroundColor: design.Tint.Hover,
  color: design.Ink.Main,
});
globalStyle(scoped(`${button}[data-add-server] > :not(svg)`), {
  fontSize: config.fontSize.T300,
  lineHeight: config.lineHeight.T300,
});

/*
 *   ┌────┐ Matrix Community      [Space]
 *   └────┘ 12,480 members
 *   Rooms about Matrix clients, servers…
 *   (              View               )
 */
globalStyle(scoped(community), {
  display: 'grid',
  gridTemplate: `
    "picture name kind" auto
    "picture count kind" auto
    "topic topic topic" 1fr
    "action action action" auto / ${toRem(40)} minmax(0, 1fr) auto`,
  columnGap: toRem(12),
  rowGap: 0,
  border: `1px solid ${design.Tint.Line}`,
  borderRadius: design.Radius.Large,
});
// Its boxes stack what the grid places, so they step aside.
globalStyle(scoped(`${community} > :first-child`, `${community} > :nth-child(2)`), {
  display: 'contents',
});
globalStyle(scoped(`${community} > :first-child > ${base(Avatar)}`), {
  gridArea: 'picture',
  width: toRem(40),
  height: toRem(40),
});
globalStyle(scoped(`${community} > :first-child > :nth-child(2)`), {
  gridArea: 'kind',
  alignSelf: 'start',
});
globalStyle(scoped(`${community} > :nth-child(2) > :first-child`), {
  gridArea: 'name',
  alignSelf: 'end',
});
// With no count to stand over, the name is level with the picture's middle.
globalStyle(
  scoped(
    `${community}:not(:has(> div:nth-child(3):not(:has(button)))) > :nth-child(2) > :first-child`,
  ),
  { gridRow: '1 / 3', alignSelf: 'center' },
);
globalStyle(scoped(`${community} > div:nth-child(3):not(:has(button))`), {
  gridArea: 'count',
  color: design.Ink.Dim,
  textTransform: 'lowercase',
});
globalStyle(scoped(`${community} > div:nth-child(3):not(:has(button)) > svg`), {
  display: 'none',
});
globalStyle(scoped(`${community} ${sel(roomCard.RoomCardTopic)}`), {
  gridArea: 'topic',
  ...small,
  minHeight: 0,
  margin: `${toRem(10)} 0`,
  color: design.Ink.Dim,
});
globalStyle(scoped(`${community} > :last-child:is(button, :has(button))`), { gridArea: 'action' });
globalStyle(scoped(`${community} ${button}`), {
  height: CONTROL,
  borderRadius: design.Radius.Medium,
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});

/* ── Create Room, Create Space, Create Chat ───────────────────────────────── */

const form = '[data-create-form]';
globalStyle(
  scoped(`${form} > div > ${textSize('L400')}`, `${form} > div > div > ${textSize('L400')}`),
  { ...small, color: design.Ink.Dim },
);
globalStyle(scoped(`:has(> ${form})`), { gap: toRem(24) });
globalStyle(scoped(`${form} > div:has(> ${textSize('L400')})`), { gap: toRem(8) });
globalStyle(scoped(`${form} ${base(Input)}`), {
  height: CONTROL,
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});

// A choice is a name with what it means under it.
const choice = `${form} button${card}`;
globalStyle(scoped(choice), { padding: `${toRem(10)} ${toRem(14)} !important` });
globalStyle(scoped(`${choice}[aria-pressed=false]`), { boxShadow: design.Shade.Edge });
globalStyle(scoped(`${choice} :has(> ${textSize('H6')})`), {
  display: 'grid',
  gridTemplateColumns: 'auto 1fr',
  gridAutoFlow: 'dense',
  justifyItems: 'start',
  alignItems: 'center',
  gap: `0 ${toRem(8)}`,
});
globalStyle(scoped(`${choice} ${textSize('H6')}`), { fontWeight: config.fontWeight.W500 });
globalStyle(scoped(`${choice} ${textSize('T300')}`), {
  gridColumn: '1 / -1',
  ...small,
  color: design.Ink.Dim,
  opacity: 1,
});
globalStyle(scoped(`${choice} svg`), {
  width: toRem(18),
  height: toRem(18),
  color: design.Ink.Dim,
});
globalStyle(scoped(`:has(> ${choice})`), { gap: toRem(8) });

// Options are ruled rows, as in Settings.
const option = `${form} div${card}`;
globalStyle(scoped(`${form} > div:has(> div${card})`), { gap: 0 });
globalStyle(scoped(option), {
  padding: `${toRem(12)} 0 !important`,
  border: 'none',
  borderTop: `1px solid ${design.Tint.Line}`,
  borderRadius: '0 !important',
  backgroundColor: 'transparent',
});
globalStyle(scoped(`${form} > div > :not(${card}) + div${card}`), { borderTop: 'none' });

const submit = `${form} > :last-child:has(> ${button}[type=submit])`;
globalStyle(scoped(submit), { alignItems: 'flex-end' });
globalStyle(scoped(`${submit} > ${button}`), {
  height: CONTROL,
  padding: `0 ${toRem(18)}`,
  '@media': { [MOBILE_MEDIA]: { height: CONTROL_TOUCH } },
});

/* ── Gallery: one line of controls over the wall ──────────────────────────── */

const bar = sel(gallery.GalleryBar);
globalStyle(scoped(bar), {
  flexFlow: 'row wrap',
  alignItems: 'center',
  padding: `${toRem(4)} ${toRem(10)} ${toRem(4)} ${design.Space.Page}`,
  borderBottom: 'none',
});
// The room's header has a lit gallery button; a title would say it again.
globalStyle(scoped(`${bar} > :first-child`), { order: 1, marginLeft: 'auto' });
globalStyle(scoped(`${bar} > :first-child > svg:first-child`, `${bar} > :first-child > :empty`), {
  display: 'none',
});
globalStyle(scoped(`${bar} > :first-child > ${textSize('H4')}`), spokenOnly);
globalStyle(scoped(`${bar} > :nth-child(3)`), { order: 2, width: '100%' });
globalStyle(scoped(sel(gallery.GalleryContent)), {
  padding: `0 ${design.Space.Page} ${toRem(56)}`,
});
globalStyle(scoped(`${sel(gallery.GalleryDateHeader)} p`), {
  ...small,
  color: design.Ink.Dim,
  opacity: 1,
});
globalStyle(scoped(sel(gallery.GalleryGrid)), {
  gridTemplateColumns: `repeat(auto-fill, minmax(${toRem(150)}, 1fr))`,
  gap: toRem(4),
  '@media': { [MOBILE_MEDIA]: { gridTemplateColumns: 'repeat(3, 1fr)' } },
});
globalStyle(scoped(sel(gallery.GalleryTile)), { borderRadius: design.Radius.Small });

/* ── Quick switcher: the field in the corner, the rows under it ───────────── */

const switcher = sel(search.SearchModal);
globalStyle(scoped(switcher), { maxHeight: `min(${toRem(640)}, 80dvh)` });
globalStyle(scoped(`${switcher} > :first-child`), { padding: `${toRem(6)} !important` });
globalStyle(scoped(`${switcher} ${base(Input)}`), { height: toRem(44) });
globalStyle(scoped(`${switcher} div:has(> ${base(MenuItem)})`), {
  padding: `0 ${toRem(6)} ${toRem(6)} !important`,
});
globalStyle(scoped(`${switcher} ${base(MenuItem)}`), { height: toRem(44) });
globalStyle(scoped(`${switcher} ${base(MenuItem)} b`), { fontWeight: config.fontWeight.W400 });

/* ── A thread beside the room ─────────────────────────────────────────────── */

// Threads and Thread say what they are; their icon said it twice.
globalStyle(scoped(`${sel(thread.ThreadPanelHeader)} > :first-child > svg`), { display: 'none' });

// Four tools and the text fit one line of the panel, with a little less kept for the text.
globalStyle(scoped(`${sel(thread.ThreadPane)} ${sel(editor.EditorTextareaScroll)}`), {
  minWidth: toRem(96),
});

/* ── Pins and bookmarks are messages in a menu, not cards in one ──────────── */

globalStyle(scoped(`${base(Menu)} div${card}`), {
  border: 'none',
  borderRadius: `${design.Radius.Medium} !important`,
  backgroundColor: 'transparent',
});
globalStyle(scoped(`${base(Menu)} div${card}:hover`), { backgroundColor: design.Tint.Hover });

/* ── Sign-in: the picture, the title, the form ────────────────────────────── */

const authCard = sel(auth.AuthCard);
globalStyle(scoped(sel(auth.AuthLayout)), {
  '@media': { [DESKTOP_MEDIA]: { justifyContent: 'center' } },
});
globalStyle(scoped(authCard), {
  maxWidth: toRem(412),
  marginTop: 0,
  '@media': { [DESKTOP_MEDIA]: { marginBlock: 'auto' } },
});
globalStyle(scoped(`${authCard} ${base(Header)}`), {
  height: 'auto',
  padding: `${toRem(28)} ${toRem(28)} 0`,
});
globalStyle(scoped(sel(auth.AuthLogo)), { width: toRem(56), height: toRem(56), borderRadius: 0 });
// The picture's own label names the app.
globalStyle(scoped(`${sel(auth.AuthHeader)} p`), spokenOnly);
const authContent = sel(auth.AuthCardContent);
globalStyle(scoped(authContent), {
  maxWidth: 'none',
  minHeight: 0,
  gap: toRem(16),
  padding: `${toRem(12)} ${toRem(28)} ${toRem(24)}`,
});
// The title is the form's, and the server is asked for before the form is known.
globalStyle(scoped(`${authContent} > div:has(> h1)`), { display: 'contents' });
globalStyle(scoped(`${authContent} h1`), { order: -1, opacity: 1 });
globalStyle(scoped(`${authContent} > div > [data-spacing-node]:empty`), { display: 'none' });
globalStyle(scoped(`${authContent} > div:has(> h1) > p`), { ...small, color: design.Ink.Dim });
globalStyle(scoped(`${authContent} p a`), { textDecoration: 'underline' });

/* ── Someone's card ───────────────────────────────────────────────────────── */

// It is painted behind the picture, whose corners are round.
globalStyle(scoped(sel(person.UserAvatarContainer)), { borderRadius: '28%' });

/*
 * The status bubble lies half on the banner, which can be any picture, and half
 * on the card. The darkest surface with an edge in the text's colour and a
 * shadow stands off both.
 */
const bubble = sel(person.UserHeroStatus);
const bubbleEdge = `color-mix(in srgb, ${design.Ink.Main} 45%, transparent)`;
globalStyle(scoped(bubble, `${bubble}::before`, `${bubble}::after`), {
  backgroundColor: design.Surface.Canvas,
  borderColor: bubbleEdge,
  boxShadow: '0 2px 8px rgba(0, 0, 0, 0.35)',
});
globalStyle(scoped(bubble), {
  padding: `${toRem(6)} ${toRem(12)}`,
  color: design.Ink.Main,
  fontWeight: config.fontWeight.W500,
});

globalStyle(scoped(`${sel(person.UserHero)} + div ${textSize('H4')}`), {
  fontSize: config.fontSize.H2,
  lineHeight: config.lineHeight.H2,
});

/* ── Before a call: who is in it in the middle, the controls at the foot ──── */

const waiting = sel(call.CallViewContent);
globalStyle(scoped(waiting), { padding: design.Space.Page, alignItems: 'stretch' });
globalStyle(scoped(`${waiting} > div`), {
  maxWidth: `${toRem(560)} !important`,
  alignItems: 'center',
});
globalStyle(scoped(`${waiting} > div > *`), { width: '100%', maxWidth: toRem(382) });
// The first and the last push everything between them to the middle.
globalStyle(scoped(`${waiting} > div > :first-child`), { marginTop: 'auto' });
globalStyle(scoped(`${waiting} ${sel(call.PrescreenMessage)}`), { marginBottom: 'auto' });
// Nobody in it yet: the message is all there is.
globalStyle(
  scoped(`${waiting} ${sel(call.ControlCard)}:first-child ~ ${sel(call.PrescreenMessage)}`),
  { marginTop: 'auto' },
);
const waitingBar = `${waiting} ${sel(call.ControlCard)}`;
globalStyle(scoped(waitingBar), {
  order: 1,
  width: 'auto',
  maxWidth: '100%',
  marginTop: '0 !important',
  padding: 0,
  gap: toRem(10),
  justifyContent: 'center',
  border: 'none',
  backgroundColor: 'transparent',
});
globalStyle(scoped(`${waitingBar} > div:has(> ${base(IconButton)}, > * > ${base(IconButton)})`), {
  gap: toRem(4),
  padding: toRem(4),
  borderRadius: design.Radius.Large,
  backgroundColor: design.Surface.Inset,
});
globalStyle(scoped(`${waitingBar} ${sel(call.ControlDivider)}`), { display: 'none' });
globalStyle(scoped(`${waitingBar} ${button}`), {
  height: toRem(48),
  padding: `0 ${toRem(24)}`,
  borderRadius: design.Radius.Large,
});
globalStyle(scoped(`${waitingBar} ${button}:not(:disabled)`), {
  backgroundColor: color.Primary.Main,
  color: color.Primary.OnMain,
});
