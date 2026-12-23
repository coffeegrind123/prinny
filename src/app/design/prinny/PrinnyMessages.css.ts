import { globalStyle } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';
import { Avatar, AvatarFallback } from '../../../../vendor/folds/src/components/avatar/Avatar.css';
import { Badge } from '../../../../vendor/folds/src/components/badge/Badge.css';
import { IconButton } from '../../../../vendor/folds/src/components/icon-button/IconButton.css';
import { Line } from '../../../../vendor/folds/src/components/line/Line.css';
import * as layout from '../../components/message/layout/layout.css';
import * as poll from '../../components/message/content/PollContent.css';
import * as reply from '../../components/message/Reply.css';
import * as editor from '../../components/editor/Editor.css';
import * as members from '../../features/room/MembersDrawer.css';
import * as following from '../../features/room/RoomViewFollowing.css';
import * as nav from '../../components/nav/styles.css';
import * as presence from '../../components/presence/styles.css';
import * as html from '../../styles/CustomHtml.css';
import { MOBILE_MEDIA } from '../scope';
import { design } from './PrinnyTokens.css';
import { base, scoped, sel } from './selector';

/*
 * What is inside a conversation: names and initials, reply lines, dividers,
 * the three message layouts, polls, the composer's own controls.
 */

const messageRow = base(layout.MessageBase);

/** Text at one of the design's small steps, whatever folds size the markup asked for. */
const small = {
  fontSize: config.fontSize.T200,
  lineHeight: config.lineHeight.T200,
};

/* ── Avatars are one shape, and initials fill them alike, whatever the size ─ */

globalStyle(scoped(base(Avatar)), { borderRadius: '28%' });
globalStyle(scoped(sel(AvatarFallback)), { containerType: 'inline-size' });
globalStyle(scoped(`${sel(AvatarFallback)} > :not(svg)`), {
  fontSize: `max(38cqw, ${toRem(12)})`,
  lineHeight: 1,
  fontWeight: config.fontWeight.W600,
});

/* ── Replies: a quiet line over the message ───────────────────────────────── */

const quote = sel(reply.Reply);
globalStyle(scoped(quote), { gap: toRem(8), color: design.Ink.Dim });
globalStyle(scoped(`${quote}:hover`), { color: design.Ink.Main });
globalStyle(scoped(`${quote} > :first-child`), {
  gap: toRem(8),
  // The name's colour is written inline, and here it would be louder than the message's own.
  color: `${design.Ink.Main} !important`,
});
globalStyle(scoped(`${quote} > :first-child > svg`), {
  width: toRem(14),
  height: toRem(14),
  color: design.Ink.Dim,
});
globalStyle(scoped(`${quote} *`), small);
globalStyle(scoped(`${quote} > :last-child`), { minWidth: 0 });
globalStyle(scoped(sel(reply.ReplyContent)), { opacity: 1 });

/* ── In lists, people's pictures are a step larger than room icons ────────── */

const listAvatar = [base(nav.NavItem), sel(members.DrawerVirtualItem)].map(
  (list) => `${list} ${sel(presence.AvatarPresence)} > ${base(Avatar)}`,
);
globalStyle(scoped(...listAvatar), { width: toRem(28), height: toRem(28) });

/* ── A thread under its first message: a link, not a box ──────────────────── */

globalStyle(scoped('[data-thread-summary]'), {
  height: toRem(32),
  marginTop: '0 !important',
  marginLeft: toRem(-6),
  padding: `0 ${toRem(10)} 0 ${toRem(6)} !important`,
  border: 'none !important',
  boxShadow: 'none',
  borderRadius: `${design.Radius.Small} !important`,
});
globalStyle(scoped('[data-thread-summary]:hover'), {
  backgroundColor: `${design.Tint.Hover} !important`,
});

/* ── Dividers: a day is a label, new messages a line that ends in a word ──── */

const divider = (kind: string) => `[data-divider=${kind}]`;
globalStyle(scoped(`${divider('day')}, ${divider('new')}`), { gap: toRem(12) });
globalStyle(scoped(`${divider('day')} > ${base(Line)}`), { display: 'none' });
globalStyle(scoped(divider('day')), { justifyContent: 'flex-start' });
globalStyle(scoped(`${divider('new')} > ${base(Line)}`), {
  borderColor: `color-mix(in srgb, ${design.Ink.Main} 45%, transparent)`,
});
globalStyle(scoped(`${divider('day')} > ${base(Badge)}`, `${divider('new')} > ${base(Badge)}`), {
  height: 'auto',
  padding: 0,
  backgroundColor: 'transparent',
});
globalStyle(scoped(`${divider('day')} p`), { ...small, color: design.Ink.Dim });
globalStyle(scoped(`${divider('new')} p`), {
  ...small,
  color: design.Ink.Main,
  textTransform: 'none !important' as 'none',
});

/* ── A mention is a tinted word ───────────────────────────────────────────── */

const ownMention = sel(html.MentionPlain.classNames.variants.highlight.true);
globalStyle(scoped(ownMention), {
  padding: `0 ${toRem(3)}`,
  borderRadius: toRem(4),
  backgroundColor: `color-mix(in srgb, ${color.Primary.Main} 16%, transparent)`,
  color: design.Ink.Main,
  fontWeight: config.fontWeight.W500,
});

// Dim ink is as faint as text may be, so folds' opacity for quiet text does not come on top.
globalStyle(scoped('[data-room-intro] *', `${base(following.RoomViewFollowing)} *`), {
  opacity: 1,
});

/* ── The start of a room lines up with the page, not with message text ────── */

globalStyle(scoped('[data-room-intro]'), {
  padding: `${toRem(20)} ${design.Space.Page} ${toRem(16)} !important`,
});
globalStyle(scoped(`[data-room-intro] ${base(Avatar)}`), { width: toRem(72), height: toRem(72) });
globalStyle(scoped('[data-room-intro] button > *'), {
  fontSize: config.fontSize.T300,
  lineHeight: config.lineHeight.T300,
});
globalStyle(scoped('[data-room-intro] button'), {
  height: toRem(36),
  padding: `0 ${toRem(14)}`,
  borderRadius: design.Radius.Medium,
  '@media': { [MOBILE_MEDIA]: { height: toRem(38.3) } },
});
const introText = '[data-room-intro] p:not(button *)';
globalStyle(scoped(`${introText}:first-child`), {
  fontSize: config.fontSize.H2,
  lineHeight: config.lineHeight.H2,
});
globalStyle(scoped(`${introText}:not(:first-child)`), { ...small, color: design.Ink.Dim });

/* ── Bubbles ──────────────────────────────────────────────────────────────── */

/*
 *   A  Alice 14:09                                    You 14:15
 *      ╭ I can order more ╮           ╭ Nice, adding it to the wiki ╮
 *
 * The bubble is the text's. A reply line stands over it and a picture beside
 * it, neither in a box of its own.
 */
const bubble = sel(layout.BubbleContent);
const text = base(layout.MessageTextBody);
// A few large emoji on their own are a picture, not a sentence.
const jumbo = sel(layout.MessageTextBody.classNames.variants.jumboEmoji.true);
const bubbleText = `${text}:not(${jumbo})`;
globalStyle(scoped(bubble), {
  padding: 0,
  backgroundColor: 'transparent',
  borderRadius: 0,
});
globalStyle(scoped(`${bubble} ${bubbleText}`), {
  width: 'fit-content',
  maxWidth: '100%',
  margin: `${toRem(2)} 0`,
  padding: `${toRem(7)} ${toRem(13)}`,
  borderRadius: design.Radius.Bubble,
  borderTopLeftRadius: toRem(6),
  backgroundColor: design.Surface.Inset,
});
const own = sel(layout.BubbleContentOwn);
globalStyle(scoped(own), { color: design.Ink.Main });
globalStyle(scoped(`${own} > *`), { alignItems: 'flex-end' });
globalStyle(scoped(`${own} ${bubbleText}`), {
  marginLeft: 'auto',
  borderRadius: design.Radius.Bubble,
  borderTopRightRadius: toRem(6),
  backgroundColor: color.Primary.Main,
  color: color.Primary.OnMain,
});
globalStyle(scoped(`${own} ${bubbleText} a`), {
  color: 'inherit',
  textDecoration: 'underline',
});
// Yours need no picture: the side says whose they are.
globalStyle(scoped(`[data-own]:has(${own}) > ${sel(layout.BubbleBefore)}`), { display: 'none' });

/* ── Compact: time, name and text on one line, the rest from the left edge ── */

/*
 *   14:12 Edda K  +1 for ply. Here is the offcut script I use:
 *   ╭ python ─────────╮
 *
 * The header floats, so text runs on after it and anything in a box clears it.
 */
const compactHeader = sel(layout.CompactHeader);
const compact = `:has(> ${compactHeader})`;
// Written out, because `:has` does not nest.
const compactRow = `${messageRow}:has(> * > ${compactHeader})`;
globalStyle(scoped(compactRow), {
  paddingBlock: toRem(3),
});
// A denser layout, so each Message Spacing step is a fraction of what it is elsewhere.
Object.entries({ 0: 0, 100: 0, 200: 1, 300: 2, 400: 2, 500: 6 }).forEach(([step, gap]) => {
  const spacing = layout.MessageBase.classNames.variants.space[step as '400'];
  globalStyle(scoped(`${compactRow}${sel(spacing)}`), { marginTop: toRem(gap) });
});
globalStyle(scoped(compact), { display: 'flow-root' });
globalStyle(scoped(compactHeader), {
  position: 'static',
  float: 'left',
  width: 'auto',
  maxWidth: '100%',
  marginRight: toRem(10),
});
// A name and its time, in every layout.
globalStyle(scoped(`${messageRow} :has(> ${sel(layout.Username)})`), { gap: toRem(8) });
globalStyle(scoped(`${compactHeader} :has(> ${sel(layout.Username)})`), { gap: toRem(10) });
globalStyle(scoped(`${compactHeader} :has(> ${sel(layout.Username)}) > span:has(time)`), {
  order: -1,
});
const compactBody = `${compactHeader} + *`;
globalStyle(scoped(compactBody, `${compactBody} :has(${text})`), { display: 'block' });
globalStyle(
  scoped(
    // A picture, a file or a poll, and what stands under text: link previews, reactions.
    `${compactBody} > :not(:has(${text})):not(:has(${sel(reply.Reply)}))`,
    `${compactBody} :has(> ${text}) > :not(${text})`,
    `${compactBody} ${sel(html.CodeBlock)}`,
    `${compactBody} blockquote`,
  ),
  { clear: 'left' },
);
globalStyle(scoped(`${compactBody} ${sel(html.CodeBlock)}`), {
  width: 'fit-content',
  maxWidth: '100%',
});

/* ── Polls: one box, a bar under each answer ──────────────────────────────── */

globalStyle(scoped('[data-poll]'), {
  width: toRem(480),
  maxWidth: '100%',
  padding: `${toRem(12)} ${toRem(14)}`,
  borderRadius: design.Radius.Medium,
  backgroundColor: design.Surface.Inset,
  boxShadow: `inset 0 0 0 1px ${design.Tint.Line}`,
});
globalStyle(scoped(sel(poll.PollOption)), {
  padding: `${toRem(8)} 0 ${toRem(14)}`,
  border: 'none',
  borderRadius: 0,
});
globalStyle(scoped(sel(poll.PollOptionBar), `${sel(poll.PollOption)}::before`), {
  inset: `auto 0 ${toRem(2)}`,
  height: toRem(6),
  borderRadius: config.radii.Pill,
  backgroundColor: color.Primary.Main,
});
// The track the bar runs in.
globalStyle(scoped(`${sel(poll.PollOption)}::before`), {
  content: '""',
  position: 'absolute',
  backgroundColor: design.Tint.Press,
});
globalStyle(scoped(`${sel(poll.PollOptionWinner)} ${sel(poll.PollOptionBar)}`), {
  backgroundColor: color.Success.Main,
});

/* ── Composer: quiet tools, and Send lights up when there is text ─────────── */

const tools = `${sel(editor.EditorOptions)} ${base(IconButton)}`;
globalStyle(scoped(`${tools}:not([aria-pressed=true]):not(:hover)`), {
  color: design.Ink.Dim,
  backgroundColor: 'transparent',
});
// Send stands apart by lighting up, not by a rule before it.
globalStyle(scoped(`${sel(editor.EditorOptionsAfter)} > div:empty`), { display: 'none' });
globalStyle(scoped(`${tools} > svg`), { width: toRem(18), height: toRem(18) });
globalStyle(scoped(sel(editor.EditorOptions)), {
  '@media': { [MOBILE_MEDIA]: { padding: `${toRem(4)} ${toRem(3)}` } },
});
globalStyle(scoped(tools), {
  '@media': {
    'screen and (min-width: 751px)': { width: toRem(36), height: toRem(36) },
    [MOBILE_MEDIA]: { width: toRem(34), height: toRem(38.3) },
  },
});
globalStyle(
  scoped(
    `${sel(editor.Editor)}:not(:has([data-slate-placeholder])) ${tools}[aria-label=Send]:not(:disabled)`,
  ),
  { color: color.Primary.OnMain, backgroundColor: color.Primary.Main },
);
globalStyle(scoped(`${sel(editor.Editor)} [data-slate-placeholder] *`), {
  color: design.Ink.Dim,
  opacity: 1,
});

/* ── Who is following, and the People panel ───────────────────────────────── */

globalStyle(scoped(`${base(following.RoomViewFollowing)} *`), {
  fontSize: config.fontSize.L400,
  lineHeight: config.lineHeight.L400,
  fontWeight: config.fontWeight.W400,
});
globalStyle(scoped(base(following.RoomViewFollowing)), { color: design.Ink.Dim });
const memberTools = `${sel(members.MemberDrawerContent)} ${sel(members.DrawerGroup)}`;
globalStyle(scoped(sel(members.MembersGroupLabel)), { ...small, color: design.Ink.Dim });
globalStyle(scoped(`${memberTools} p`), {
  ...small,
  color: design.Ink.Dim,
  fontWeight: config.fontWeight.W400,
});
