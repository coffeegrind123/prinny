import { produce } from 'immer';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import {
  IRoomTimelineData,
  MatrixClient,
  MatrixEvent,
  MatrixEventEvent,
  NotificationCountType,
  Room,
  RoomEvent,
  SyncState,
} from 'matrix-js-sdk';
import { ReceiptContent, ReceiptType } from 'matrix-js-sdk/lib/@types/read_receipts';
import { useCallback, useEffect } from 'react';
import {
  Membership,
  NotificationType,
  RoomAccountDataEvent,
  RoomToUnread,
  UnreadInfo,
  Unread,
  StateEvent,
} from '../../../types/matrix/room';
import {
  getAllParents,
  getNotificationType,
  getRoomMarkedUnread,
  getUnreadInfo,
  getUnreadInfos,
  isNotificationEvent,
} from '../../utils/room';
import { roomToParentsAtom } from './roomToParents';
import { readRoomThreadUnreads } from '../threadUnreads';
import { unreadAfterThreadedReceipts } from '../../utils/threads';
import { archivedDirectsAtom } from '../archivedDirects';
import { useStateEventCallback } from '../../hooks/useStateEventCallback';
import { useSyncState } from '../../hooks/useSyncState';
import { useRoomsNotificationPreferencesContext } from '../../hooks/useRoomsNotificationPreferences';

/** Quiet time after a notification-preference change before unread counts are rebuilt. */
const PREFERENCES_SETTLE_MS = 150;

export type RoomToUnreadAction =
  | {
      type: 'RESET';
      unreadInfos: UnreadInfo[];
    }
  | {
      type: 'PUT';
      unreadInfo: UnreadInfo;
    }
  | {
      type: 'DELETE';
      roomId: string;
    };

const EMPTY_UNREAD: Unread = { highlight: 0, total: 0, from: null, marked: false };

export const unreadInfoToUnread = (unreadInfo: UnreadInfo): Unread => ({
  highlight: unreadInfo.highlight,
  total: unreadInfo.total,
  from: null,
  marked: unreadInfo.marked,
});

/**
 * Whether any room contributing to a parent is marked unread.
 *
 * Counts propagate to parents as deltas, which works because addition has an
 * inverse. `marked` is a boolean OR, which does not — you cannot subtract one
 * child's `true` from a parent and learn whether the others were also true. So
 * it is recomputed from the parent's `from` set each time instead, which is the
 * only representation that stays correct when a marked child is removed while
 * another marked sibling remains.
 */
const anyMarked = (roomToUnread: RoomToUnread, from: Set<string>): boolean => {
  let marked = false;
  from.forEach((roomId) => {
    if (roomToUnread.get(roomId)?.marked) marked = true;
  });
  return marked;
};

const putUnreadInfo = (
  roomToUnread: RoomToUnread,
  allParents: Set<string>,
  unreadInfo: UnreadInfo,
) => {
  const oldUnread = roomToUnread.get(unreadInfo.roomId) ?? EMPTY_UNREAD;
  roomToUnread.set(unreadInfo.roomId, unreadInfoToUnread(unreadInfo));

  const newH = unreadInfo.highlight - oldUnread.highlight;
  const newT = unreadInfo.total - oldUnread.total;

  allParents.forEach((parentId) => {
    const oldParentUnread = roomToUnread.get(parentId) ?? EMPTY_UNREAD;
    const newFrom = new Set([...(oldParentUnread.from ?? []), unreadInfo.roomId]);
    roomToUnread.set(parentId, {
      highlight: oldParentUnread.highlight + newH,
      total: oldParentUnread.total + newT,
      from: newFrom,
      marked: anyMarked(roomToUnread, newFrom),
    });
  });
};

const deleteUnreadInfo = (roomToUnread: RoomToUnread, allParents: Set<string>, roomId: string) => {
  const oldUnread = roomToUnread.get(roomId);
  if (!oldUnread) return;
  roomToUnread.delete(roomId);

  allParents.forEach((parentId) => {
    const oldParentUnread = roomToUnread.get(parentId);
    if (!oldParentUnread) return;
    const newFrom = new Set([...(oldParentUnread.from ?? roomId)]);
    newFrom.delete(roomId);
    if (newFrom.size === 0) {
      roomToUnread.delete(parentId);
      return;
    }
    roomToUnread.set(parentId, {
      highlight: oldParentUnread.highlight - oldUnread.highlight,
      total: oldParentUnread.total - oldUnread.total,
      from: newFrom,
      marked: anyMarked(roomToUnread, newFrom),
    });
  });
};

export const unreadEqual = (u1: Unread, u2: Unread): boolean => {
  const countEqual = u1.highlight === u2.highlight && u1.total === u2.total;

  if (!countEqual) return false;
  // Without this, flagging a room unread produces an Unread that compares equal
  // to the old one (both have zero counts), the PUT is discarded as a no-op,
  // and nothing re-renders.
  if (u1.marked !== u2.marked) return false;

  const f1 = u1.from;
  const f2 = u2.from;
  if (f1 === null && f2 === null) return true;
  if (f1 === null || f2 === null) return false;

  if (f1.size !== f2.size) return false;

  let fromEqual = true;
  f1?.forEach((item) => {
    if (!f2?.has(item)) {
      fromEqual = false;
    }
  });

  return fromEqual;
};

/**
 * The account's unread, for the app badge and the favicon. A space's entry repeats what the rooms
 * under it already count, so only rooms (`from: null`) are added up.
 */
export const getTotalUnread = (
  roomToUnread: RoomToUnread,
): { total: number; highlight: number } => {
  let total = 0;
  let highlight = 0;
  roomToUnread.forEach((unread) => {
    if (unread.from !== null) return;
    total += unread.total;
    highlight += unread.highlight;
  });
  return { total, highlight };
};

const baseRoomToUnread = atom<RoomToUnread>(new Map());
const baseArchivedToUnread = atom<RoomToUnread>(new Map());

/**
 * Unread of archived DMs, kept out of roomToUnreadAtom so that nothing summing
 * that (badges, the favicon, the tray, spaces) counts them. The Archived link
 * and page show it.
 */
export const archivedToUnreadAtom = atom((get) => get(baseArchivedToUnread));

/** Unread of the joined rooms except archived DMs, whose unread is in archivedToUnreadAtom. */
export const roomToUnreadAtom = atom<RoomToUnread, [RoomToUnreadAction], undefined>(
  (get) => get(baseRoomToUnread),
  (get, set, action) => {
    const archived = get(archivedDirectsAtom);
    if (action.type === 'RESET') {
      const draftRoomToUnread: RoomToUnread = new Map();
      const archivedToUnread: RoomToUnread = new Map();
      action.unreadInfos.forEach((unreadInfo) => {
        if (archived.has(unreadInfo.roomId)) {
          archivedToUnread.set(unreadInfo.roomId, unreadInfoToUnread(unreadInfo));
          return;
        }
        putUnreadInfo(
          draftRoomToUnread,
          getAllParents(get(roomToParentsAtom), unreadInfo.roomId),
          unreadInfo,
        );
      });
      set(baseRoomToUnread, draftRoomToUnread);
      set(baseArchivedToUnread, archivedToUnread);
      return;
    }
    if (action.type === 'PUT') {
      const { unreadInfo } = action;
      if (archived.has(unreadInfo.roomId)) {
        const unread = unreadInfoToUnread(unreadInfo);
        const current = get(baseArchivedToUnread).get(unreadInfo.roomId);
        if (current && unreadEqual(current, unread)) {
          return;
        }
        set(
          baseArchivedToUnread,
          new Map(get(baseArchivedToUnread)).set(unreadInfo.roomId, unread),
        );
        return;
      }
      const currentUnread = get(baseRoomToUnread).get(unreadInfo.roomId);
      if (currentUnread && unreadEqual(currentUnread, unreadInfoToUnread(unreadInfo))) {
        // Do not update if unread data has not changes
        // like total & highlight
        return;
      }
      set(
        baseRoomToUnread,
        produce(get(baseRoomToUnread), (draftRoomToUnread) =>
          putUnreadInfo(
            draftRoomToUnread,
            getAllParents(get(roomToParentsAtom), unreadInfo.roomId),
            unreadInfo,
          ),
        ),
      );
      return;
    }
    if (get(baseArchivedToUnread).has(action.roomId)) {
      const archivedToUnread = new Map(get(baseArchivedToUnread));
      archivedToUnread.delete(action.roomId);
      set(baseArchivedToUnread, archivedToUnread);
    }
    if (get(baseRoomToUnread).has(action.roomId)) {
      set(
        baseRoomToUnread,
        produce(get(baseRoomToUnread), (draftRoomToUnread) =>
          deleteUnreadInfo(
            draftRoomToUnread,
            getAllParents(get(roomToParentsAtom), action.roomId),
            action.roomId,
          ),
        ),
      );
    }
  },
);

export const useBindRoomToUnreadAtom = (mx: MatrixClient, unreadAtom: typeof roomToUnreadAtom) => {
  const setUnreadAtom = useSetAtom(unreadAtom);
  const roomsNotificationPreferences = useRoomsNotificationPreferencesContext();
  const archivedDirects = useAtomValue(archivedDirectsAtom);

  // Archiving or unarchiving a DM moves its unread between the two maps.
  useEffect(() => {
    setUnreadAtom({
      type: 'RESET',
      unreadInfos: getUnreadInfos(mx),
    });
  }, [mx, setUnreadAtom, archivedDirects]);

  useSyncState(
    mx,
    useCallback(
      (state, prevState) => {
        if (
          (state === SyncState.Prepared && prevState === null) ||
          (state === SyncState.Syncing && prevState !== SyncState.Syncing)
        ) {
          setUnreadAtom({
            type: 'RESET',
            unreadInfos: getUnreadInfos(mx),
          });
        }
      },
      [mx, setUnreadAtom],
    ),
  );

  useEffect(() => {
    const handleTimelineEvent = (
      mEvent: MatrixEvent,
      room: Room | undefined,
      toStartOfTimeline: boolean | undefined,
      removed: boolean,
      data: IRoomTimelineData,
    ) => {
      if (!room || !data.liveEvent || room.isSpaceRoom() || !isNotificationEvent(mEvent)) return;
      if (getNotificationType(mx, room.roomId) === NotificationType.Mute) {
        setUnreadAtom({
          type: 'DELETE',
          roomId: room.roomId,
        });
        return;
      }

      if (mEvent.getSender() === mx.getUserId()) return;
      setUnreadAtom({ type: 'PUT', unreadInfo: getUnreadInfo(room) });
    };
    mx.on(RoomEvent.Timeline, handleTimelineEvent);
    return () => {
      mx.removeListener(RoomEvent.Timeline, handleTimelineEvent);
    };
  }, [mx, setUnreadAtom]);

  useEffect(() => {
    // The Timeline event of an encrypted message arrives before decryption,
    // when the counts cannot know it mentions us; the SDK corrects them
    // before re-emitting Decrypted. Without this refresh a mention badge in
    // an E2EE room waited for the next unrelated event to appear.
    const handleDecrypted = (event: MatrixEvent, error?: Error) => {
      if (error || event.isDecryptionFailure() || !isNotificationEvent(event)) return;
      const room = mx.getRoom(event.getRoomId());
      const userId = mx.getUserId();
      const eventId = event.getId();
      if (
        !room ||
        !userId ||
        !eventId ||
        room.isSpaceRoom() ||
        room.getMyMembership() !== Membership.Join ||
        event.getSender() === userId ||
        getNotificationType(mx, room.roomId) === NotificationType.Mute ||
        room.hasUserReadEvent(userId, eventId)
      ) {
        return;
      }
      setUnreadAtom({ type: 'PUT', unreadInfo: getUnreadInfo(room) });
    };
    mx.on(MatrixEventEvent.Decrypted, handleDecrypted);
    return () => {
      mx.removeListener(MatrixEventEvent.Decrypted, handleDecrypted);
    };
  }, [mx, setUnreadAtom]);

  useEffect(() => {
    const handleReceipt = (mEvent: MatrixEvent, room: Room) => {
      const myUserId = mx.getUserId();
      if (!myUserId) return;
      if (room.isSpaceRoom()) return;
      const content = mEvent.getContent<ReceiptContent>();

      const isMyReceipt = Object.keys(content).find((eventId) =>
        (Object.keys(content[eventId]) as ReceiptType[]).find(
          (receiptType) => content[eventId][receiptType][myUserId],
        ),
      );
      if (isMyReceipt) {
        // A read receipt clears the counts but not an explicit MSC2867 flag —
        // those are independent, and a user who marks a room unread and then
        // scrolls it into view (which sends a receipt) expects the flag to
        // survive. `markAsRead` is what clears the flag, because that is the
        // deliberate "I have read this" action.
        if (getRoomMarkedUnread(room)) {
          setUnreadAtom({ type: 'PUT', unreadInfo: getUnreadInfo(room) });
          return;
        }

        // A threaded receipt (MSC3771) reads one timeline, not the room: with
        // thread replies hidden, reading the room sends `thread_id: "main"`
        // and the threads stay unread. Only an all-unthreaded receipt clears.
        const myThreadIds = Object.values(content).flatMap((byType) =>
          Object.values(byType).flatMap((byUser) => {
            const receipt = byUser[myUserId] as { thread_id?: unknown } | undefined;
            return receipt ? [receipt.thread_id] : [];
          }),
        );
        const threaded = myThreadIds.filter((id): id is string => typeof id === 'string');
        if (threaded.length > 0 && threaded.length === myThreadIds.length) {
          const remaining = unreadAfterThreadedReceipts(
            {
              total: room.getRoomUnreadNotificationCount(NotificationCountType.Total),
              highlight: room.getRoomUnreadNotificationCount(NotificationCountType.Highlight),
            },
            readRoomThreadUnreads(room),
            threaded,
          );
          if (remaining.total > 0 || remaining.highlight > 0) {
            setUnreadAtom({
              type: 'PUT',
              unreadInfo: {
                roomId: room.roomId,
                total: Math.max(remaining.total, remaining.highlight),
                highlight: remaining.highlight,
                marked: false,
              },
            });
            return;
          }
        }
        setUnreadAtom({ type: 'DELETE', roomId: room.roomId });
      }
    };
    mx.on(RoomEvent.Receipt, handleReceipt);
    return () => {
      mx.removeListener(RoomEvent.Receipt, handleReceipt);
    };
  }, [mx, setUnreadAtom]);

  useEffect(() => {
    // MSC2867 lives in room account data, which arrives through /sync like any
    // other event — including when ANOTHER of the user's clients sets it. This
    // is what makes the flag actually synchronise rather than being local UI.
    const handleRoomAccountData = (mEvent: MatrixEvent, room: Room) => {
      const type = mEvent.getType();
      if (
        type !== RoomAccountDataEvent.MarkedUnread &&
        type !== RoomAccountDataEvent.MarkedUnreadLegacy
      ) {
        return;
      }
      if (room.isSpaceRoom() || room.getMyMembership() !== Membership.Join) return;

      if (getRoomMarkedUnread(room)) {
        setUnreadAtom({ type: 'PUT', unreadInfo: getUnreadInfo(room) });
        return;
      }

      // Flag cleared. The room may still have real unread events behind it, so
      // this is a recompute rather than an unconditional DELETE.
      const unreadInfo = getUnreadInfo(room);
      if (unreadInfo.total > 0 || unreadInfo.highlight > 0) {
        setUnreadAtom({ type: 'PUT', unreadInfo });
        return;
      }
      setUnreadAtom({ type: 'DELETE', roomId: room.roomId });
    };
    mx.on(RoomEvent.AccountData, handleRoomAccountData);
    return () => {
      mx.removeListener(RoomEvent.AccountData, handleRoomAccountData);
    };
  }, [mx, setUnreadAtom]);

  // Applying a space's notification mode writes one push rule per room, and each
  // write lands here as a new preferences object; rebuild once the burst settles
  // rather than walking every room's unread state for each rule.
  useEffect(() => {
    const timer = setTimeout(() => {
      setUnreadAtom({
        type: 'RESET',
        unreadInfos: getUnreadInfos(mx),
      });
    }, PREFERENCES_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [mx, setUnreadAtom, roomsNotificationPreferences]);

  useEffect(() => {
    const handleMembershipChange = (room: Room, membership: string) => {
      if (membership !== Membership.Join) {
        setUnreadAtom({
          type: 'DELETE',
          roomId: room.roomId,
        });
      }
    };
    mx.on(RoomEvent.MyMembership, handleMembershipChange);
    return () => {
      mx.removeListener(RoomEvent.MyMembership, handleMembershipChange);
    };
  }, [mx, setUnreadAtom]);

  useStateEventCallback(
    mx,
    useCallback(
      (mEvent) => {
        if (mEvent.getType() === StateEvent.SpaceChild) {
          setUnreadAtom({
            type: 'RESET',
            unreadInfos: getUnreadInfos(mx),
          });
        }
      },
      [mx, setUnreadAtom],
    ),
  );
};
