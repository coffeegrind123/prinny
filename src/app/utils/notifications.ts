import { EventType, MatrixClient, MatrixEvent, ReceiptType, Room } from 'matrix-js-sdk';
import { Feature, ServerSupport } from 'matrix-js-sdk/lib/feature';
import { getRoomMarkedUnread } from './room';
import { rememberLocalReadTs, rewindLocalReadTs } from '../state/readMarkers';
import { getSettings } from '../state/settings';
import { isThreadReply, receiptThreadId } from './threads';

/**
 * Whether the server takes `thread_id` on receipts (MSC3771, spec v1.4). The
 * same feature flag the sdk uses to ask sync for per-thread counts, so the two
 * are always on together. Unknown (versions not fetched yet) counts as
 * supported, as it does for the sdk's sync filter.
 */
export const supportsThreadedReceipts = (mx: MatrixClient): boolean =>
  mx.canSupport.get(Feature.ThreadUnreadNotifications) !== ServerSupport.Unsupported;

/**
 * MSC2867: flag a room unread, or clear the flag.
 *
 * Only ever writes the stable `m.marked_unread` key — `com.famedly.marked_unread`
 * is read for compatibility (see `getRoomMarkedUnread`) but writing it too would
 * mean maintaining two sources of truth that can disagree.
 *
 * The no-op guard is load-bearing, not an optimisation: `clearRoomMarkedUnread`
 * is called from `markAsRead`, which the timeline fires on essentially every
 * scroll-to-bottom. Without the guard that is a PUT to the homeserver per
 * scroll event.
 */
export async function setRoomMarkedUnread(mx: MatrixClient, roomId: string, unread: boolean) {
  const room = mx.getRoom(roomId);
  if (!room) return;
  if (getRoomMarkedUnread(room) === unread) return;

  await mx.setRoomAccountData(roomId, EventType.MarkedUnread, { unread });
}

/**
 * Clears the MSC2867 flag if it is set, and swallows the failure if it is not.
 *
 * Deliberately never rejects: this rides along with every read receipt, and a
 * homeserver that rejects the account-data write must not take the receipt
 * with it. The flag is cosmetic; the receipt is not.
 */
async function clearRoomMarkedUnread(mx: MatrixClient, roomId: string) {
  try {
    await setRoomMarkedUnread(mx, roomId, false);
  } catch {
    // Intentionally ignored — see above.
  }
}

/**
 * Rooms the user has explicitly flagged unread while still looking at them.
 *
 * Marking a message unread does not close the room, and an open room reports
 * itself read constantly — on scroll, on focus, on every arriving event. Those
 * automatic reports would clear the flag within a frame of it being set, which
 * is exactly what "mark unread does nothing" looked like from the outside: the
 * account data was written and then immediately overwritten by the timeline.
 *
 * A plain module-level set rather than state, because nothing renders from it:
 * it only gates the automatic path, and every read of it happens inside an
 * event handler. It is cleared when the user leaves the room (RoomTimeline's
 * cleanup) or deliberately marks the room read.
 */
const autoReadSuppressedRooms = new Set<string>();

export const suppressAutoMarkAsRead = (roomId: string) => {
  autoReadSuppressedRooms.add(roomId);
};

export const releaseAutoMarkAsRead = (roomId: string) => {
  autoReadSuppressedRooms.delete(roomId);
};

/**
 * The last receipt per room that the server accepted. The SDK adds a local-echo
 * receipt the moment one is sent, so `getEventReadUpTo()` says "read" even when
 * the POST failed, and every later call would then be a no-op until a restart.
 */
const sentReceipts = new Map<string, string>();

/**
 * Should `m.fully_read` move to `target`? Element and Element X draw their
 * unread line and Jump to Unread from it, so a marker left behind by our
 * receipts shows our users a stale position there.
 *
 * Never backwards: when the current marker is later than the target (another
 * client moved it, or our live timeline is behind), it stays. A marker we
 * cannot place at all is assumed to be older, the usual case after a restart.
 */
const shouldAdvanceFullyRead = (room: Room, target: MatrixEvent): boolean => {
  const markerId = room
    .getAccountData(EventType.FullyRead)
    ?.getContent<{ event_id?: string }>()?.event_id;
  if (!markerId) return true;

  const targetId = target.getId();
  if (markerId === targetId) return false;

  const timeline = room.getLiveTimeline().getEvents();
  for (let i = timeline.length - 1; i >= 0; i -= 1) {
    const eventId = timeline[i].getId();
    if (eventId === targetId) return true;
    if (eventId === markerId) return false;
  }

  const marker = room.findEventById(markerId);
  return !marker || marker.getTs() <= target.getTs();
};

const sentThreadReceipts = new Map<string, string>();

/**
 * Marks a thread read up to `latestEvent`, its newest reply on screen.
 *
 * Threaded where the server supports it, so only this thread's count clears.
 * On a server without threaded receipts it is unthreaded, which also clears
 * the main timeline up to that point: the only receipt such a server has.
 * Repeats for the same reply are dropped, since the thread view reports on
 * every render.
 */
export async function markThreadAsRead(
  mx: MatrixClient,
  rootId: string,
  latestEvent: MatrixEvent,
  privateReceipt: boolean,
) {
  const eventId = latestEvent.getId();
  if (!eventId || latestEvent.isSending()) return;
  const key = `${latestEvent.getRoomId()}|${rootId}`;
  if (sentThreadReceipts.get(key) === eventId) return;

  const threadId = receiptThreadId({
    serverSupportsThreadedReceipts: supportsThreadedReceipts(mx),
    threadRootId: rootId,
    threadRepliesInTimeline: getSettings().threadRepliesInTimeline,
  });
  const receiptType = privateReceipt ? ReceiptType.ReadPrivate : ReceiptType.Read;

  sentThreadReceipts.set(key, eventId);
  try {
    await mx.sendReceipt(latestEvent, receiptType, threadId ? { thread_id: threadId } : {});
  } catch (err) {
    sentThreadReceipts.delete(key);
    console.warn('[unread] failed to send thread receipt', key, eventId, err);
  }
}

export type MarkAsReadOptions = {
  /**
   * Set by the timeline's own "you are looking at the bottom of this room"
   * reporting. Such a call is skipped while the room is flagged unread; a call
   * without it is the user asking for it, and always goes through.
   */
  auto?: boolean;
};

export async function markAsRead(
  mx: MatrixClient,
  roomId: string,
  privateReceipt: boolean,
  options?: MarkAsReadOptions,
) {
  const room = mx.getRoom(roomId);
  if (!room) return;

  // An automatic report loses to an explicit unread flag; a deliberate one
  // clears the suppression along with the flag.
  if (options?.auto) {
    if (autoReadSuppressedRooms.has(roomId)) return;
  } else {
    releaseAutoMarkAsRead(roomId);
  }

  // Reading the room clears an explicit unread flag, per MSC2867. Done before
  // the early returns below: a room that was marked unread but has no new
  // events hits `timeline.length === 0` or `latestEvent === null` and would
  // otherwise stay flagged forever, with "Mark as Read" appearing to do nothing.
  clearRoomMarkedUnread(mx, roomId);

  const timeline = room.getLiveTimeline().getEvents();
  const readEventId = room.getEventReadUpTo(mx.getUserId()!);

  // With thread replies hidden from the timeline, reading the room reads only
  // its main timeline: the receipt goes on the latest event that is not a
  // thread reply, and carries `thread_id: "main"`. See `receiptThreadId`.
  const threadId = receiptThreadId({
    serverSupportsThreadedReceipts: supportsThreadedReceipts(mx),
    threadRepliesInTimeline: getSettings().threadRepliesInTimeline,
  });

  const getLatestValidEvent = () => {
    for (let i = timeline.length - 1; i >= 0; i -= 1) {
      const latestEvent = timeline[i];
      const latestId = latestEvent.getId();
      if (
        latestId === readEventId &&
        (sentReceipts.get(roomId) === latestId ||
          latestId === room.getEventReadUpTo(mx.getUserId()!, true))
      ) {
        return null;
      }
      const skipped = !!threadId && isThreadReply(latestEvent);
      if (!skipped && !latestEvent.isSending()) return latestEvent;
    }
    return null;
  };
  if (timeline.length === 0) return;
  const latestEvent = getLatestValidEvent();
  if (latestEvent === null) return;

  const eventId = latestEvent.getId()!;
  try {
    // One /read_markers call moves the receipt and m.fully_read together; the
    // private receipt goes in its own slot, so hidden receipts stay hidden.
    if (threadId) {
      // /read_markers has no thread_id, so the threaded receipt goes on its
      // own and the fully-read marker, when it moves, separately.
      await mx.sendReceipt(
        latestEvent,
        privateReceipt ? ReceiptType.ReadPrivate : ReceiptType.Read,
        { thread_id: threadId },
      );
      if (shouldAdvanceFullyRead(room, latestEvent)) {
        await mx.setRoomReadMarkers(roomId, eventId);
      }
    } else if (!shouldAdvanceFullyRead(room, latestEvent)) {
      await mx.sendReadReceipt(
        latestEvent,
        privateReceipt ? ReceiptType.ReadPrivate : ReceiptType.Read,
      );
    } else if (privateReceipt) {
      await mx.setRoomReadMarkers(roomId, eventId, undefined, latestEvent);
    } else {
      await mx.setRoomReadMarkers(roomId, eventId, latestEvent);
    }
    sentReceipts.set(roomId, eventId);
    rememberLocalReadTs(roomId, latestEvent.getTs());
  } catch (err) {
    sentReceipts.delete(roomId);
    console.warn('[unread] failed to send read receipt', roomId, eventId, err);
  }
}

/**
 * "Mark unread from here": rewind the read receipt to just before `eventId`,
 * and flag the room unread.
 *
 * Both halves are needed and they do different jobs. The receipt is what puts
 * the new-message divider back above the chosen message, so returning to the
 * room lands in the right place. The MSC2867 flag is what the room list draws
 * its dot from — a rewound receipt on its own moves nothing there, because the
 * badge is fed by the server's notification counts, and those do not grow again
 * just because a receipt moved backwards. That is why this looked like it did
 * nothing: the timeline was correct and the room list, the only place anyone
 * was looking, was unchanged.
 *
 * The flag is set even when the receipt cannot be rewound — the target being
 * the first event held in the live timeline, or the one before it still
 * sending. Doing nothing at all in those cases is worse than flagging the room
 * without moving the divider.
 *
 * The rewound receipt goes in the slot `markAsRead` would use: a public one
 * while the user's receipts are private would tell the room how far they read.
 */
export async function markAsUnread(
  mx: MatrixClient,
  roomId: string,
  eventId: string,
  privateReceipt: boolean,
) {
  const room = mx.getRoom(roomId);
  if (!room) return;

  // Before the awaits: the room is open, so the timeline is free to report it
  // read at any moment, and an await is exactly where that would get in.
  suppressAutoMarkAsRead(roomId);

  const timeline = room.getLiveTimeline().getEvents();

  let targetIndex = -1;
  for (let i = 0; i < timeline.length; i++) {
    if (timeline[i].getId() === eventId) {
      targetIndex = i;
      break;
    }
  }

  const previousEvent = targetIndex > 0 ? timeline[targetIndex - 1] : undefined;
  if (previousEvent && !previousEvent.isSending()) {
    try {
      await mx.sendReadReceipt(
        previousEvent,
        privateReceipt ? ReceiptType.ReadPrivate : ReceiptType.Read,
      );
      sentReceipts.set(roomId, previousEvent.getId()!);
      rewindLocalReadTs(roomId, previousEvent.getTs());
    } catch {
      // A homeserver that refuses a backwards receipt must not cost us the
      // flag, which is the half the user actually sees.
    }
  }

  await setRoomMarkedUnread(mx, roomId, true);
}
