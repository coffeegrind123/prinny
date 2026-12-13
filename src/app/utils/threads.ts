import type { MatrixEvent } from 'matrix-js-sdk';

/**
 * Threads without the sdk's `threadSupport` mode.
 *
 * `threadSupport: true` moves every thread reply out of the main timeline into
 * per-thread timelines. Prinny shows thread replies in the main timeline by
 * default (`threadRepliesInTimeline`), so it keeps that mode off and works from
 * what the server sends anyway:
 *
 * - the thread list comes from `GET /rooms/{roomId}/threads` (spec v1.4);
 * - per-thread unread counts come from sync's `unread_thread_notifications`,
 *   which the sdk's default filter already requests whenever the server
 *   supports it, and which `Room.getUnreadNotificationCount` already adds to
 *   the room's own badge;
 * - receipts carry a `thread_id` that this module picks, because the sdk only
 *   adds one itself in `threadSupport` mode.
 */

/** `thread_id` of a receipt for the main timeline (MSC3771). */
export const MAIN_THREAD_ID = 'main';

/** True for a reply inside a thread; false for its root and for everything else. */
export const isThreadReply = (mEvent: MatrixEvent): boolean => {
  const rootId = mEvent.threadRootId;
  return !!rootId && rootId !== mEvent.getId();
};

/**
 * Which `thread_id` a read receipt should carry, or undefined for an
 * unthreaded one.
 *
 * - The server has no threaded receipts: always unthreaded, as before.
 * - Inside a thread view: that thread, so reading it clears only its count.
 * - The main timeline, with thread replies shown in it: unthreaded. Reading
 *   the timeline is reading the replies too, so one receipt clears both.
 * - The main timeline, with thread replies hidden: `main`. The replies were
 *   never on screen, so their threads must stay unread.
 */
export const receiptThreadId = (opts: {
  serverSupportsThreadedReceipts: boolean;
  threadRootId?: string;
  threadRepliesInTimeline: boolean;
}): string | undefined => {
  if (!opts.serverSupportsThreadedReceipts) return undefined;
  if (opts.threadRootId) return opts.threadRootId;
  return opts.threadRepliesInTimeline ? undefined : MAIN_THREAD_ID;
};

/** The bundled `m.thread` aggregation the server puts on a thread root. */
export type ThreadBundle = {
  count?: number;
  current_user_participated?: boolean;
  latest_event?: { event_id?: string; origin_server_ts?: number; sender?: string };
};

/** When a thread last saw activity: its latest reply, else the root itself. */
export const threadActivityTs = (rootTs: number, bundle: ThreadBundle | undefined): number => {
  const latest = bundle?.latest_event?.origin_server_ts;
  return typeof latest === 'number' && latest > rootTs ? latest : rootTs;
};

export type ThreadListItem = {
  rootId: string;
  /** Last activity, for ordering: newest thread first. */
  activityTs: number;
};

/**
 * Adds a page of thread roots to the list.
 *
 * A root can come back in a later page, or again from live updates, once a
 * new reply has moved it. The newer sighting wins, so its activity time is
 * current, and the list stays ordered newest activity first.
 */
export const mergeThreadItems = <T extends ThreadListItem>(existing: T[], incoming: T[]): T[] => {
  const byId = new Map<string, T>();
  existing.forEach((item) => byId.set(item.rootId, item));
  incoming.forEach((item) => {
    const previous = byId.get(item.rootId);
    if (!previous || item.activityTs >= previous.activityTs) byId.set(item.rootId, item);
  });
  return Array.from(byId.values()).sort((a, b) => b.activityTs - a.activityTs);
};

export type ThreadUnread = { total: number; highlight: number };

/**
 * Sums per-thread counts, e.g. for a room's Threads button or the
 * cross-room activity list.
 */
export const sumThreadUnreads = (counts: Iterable<ThreadUnread>): ThreadUnread => {
  let total = 0;
  let highlight = 0;
  Array.from(counts).forEach((count) => {
    total += count.total;
    highlight += count.highlight;
  });
  return { total, highlight };
};

const MSGTYPE_LABEL: Record<string, string> = {
  'm.image': 'Image',
  'm.video': 'Video',
  'm.audio': 'Audio',
  'm.file': 'File',
  'm.location': 'Location',
};

/** Longest preview kept; the row truncates visually, this bounds the work. */
const PREVIEW_MAX = 200;

/**
 * One line of text for a thread root in a list: the message body for text,
 * a label for media, and a placeholder for what cannot be read.
 */
export const threadRootPreview = (mEvent: MatrixEvent): string => {
  if (mEvent.isRedacted()) return 'Message deleted';
  if (mEvent.isDecryptionFailure()) return 'Unable to decrypt message';
  if (mEvent.getType() === 'm.room.encrypted') return 'Encrypted message';
  if (mEvent.getType() === 'm.sticker') return 'Sticker';

  const content = mEvent.getContent();
  const label = typeof content.msgtype === 'string' ? MSGTYPE_LABEL[content.msgtype] : undefined;
  if (label) return label;

  const body = typeof content.body === 'string' ? content.body : '';
  const line = body.replace(/\s+/g, ' ').trim();
  if (!line) return 'Message';
  return line.length > PREVIEW_MAX ? `${line.slice(0, PREVIEW_MAX)}…` : line;
};

/**
 * What a room still has unread after threaded receipts of ours, for the room
 * list's badge.
 *
 * An unthreaded receipt reads the whole room, so the store simply clears it.
 * A threaded one reads only its own timeline: `main` clears the main count
 * and leaves every thread, a thread id clears that thread and leaves the rest.
 * The sdk's counts lag until the next sync, so the timelines just read are
 * taken as zero here rather than read back from it.
 */
export const unreadAfterThreadedReceipts = (
  main: ThreadUnread,
  threads: Map<string, ThreadUnread>,
  readThreadIds: string[],
): ThreadUnread => {
  const read = new Set(readThreadIds);
  const remaining = sumThreadUnreads(
    Array.from(threads)
      .filter(([threadId]) => !read.has(threadId))
      .map(([, count]) => count),
  );
  if (read.has(MAIN_THREAD_ID)) return remaining;
  return { total: remaining.total + main.total, highlight: remaining.highlight + main.highlight };
};
