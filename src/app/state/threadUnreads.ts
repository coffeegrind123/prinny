import { atom, useAtomValue, useSetAtom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { useCallback, useEffect, useMemo } from 'react';
import {
  ClientEvent,
  MatrixClient,
  NotificationCountType,
  Room,
  RoomEvent,
  SyncState,
} from 'matrix-js-sdk';
import { ThreadUnread } from '../utils/threads';
import { useSyncState } from '../hooks/useSyncState';

/** Per room, the threads that have unread messages, with their counts. */
export type RoomThreadUnreads = Map<string, ThreadUnread>;
export type ThreadUnreadsMap = Map<string, RoomThreadUnreads>;

export const threadUnreadsAtom = atom<ThreadUnreadsMap>(new Map());

/**
 * The room's per-thread counts, as the sdk last set them from sync (or from
 * its own counting in encrypted rooms).
 *
 * The sdk keeps these in the private `Room.threadNotifications` map and offers
 * no way to list which threads have one, only to look a known thread up. The
 * map is read here, by name and defensively, because the alternative — only
 * learning thread ids from `UnreadNotifications` events — misses every count
 * set before this store started listening (cached and initial syncs). Checked
 * against matrix-js-sdk 45.2.0; if the field disappears, this returns nothing
 * and thread badges go quiet rather than wrong.
 */
export const readRoomThreadUnreads = (room: Room): RoomThreadUnreads => {
  const result: RoomThreadUnreads = new Map();
  const raw = (room as unknown as { threadNotifications?: unknown }).threadNotifications;
  if (!(raw instanceof Map)) return result;

  raw.forEach((_value, threadId) => {
    if (typeof threadId !== 'string') return;
    const total = room.getThreadUnreadNotificationCount(threadId, NotificationCountType.Total);
    const highlight = room.getThreadUnreadNotificationCount(
      threadId,
      NotificationCountType.Highlight,
    );
    if (total > 0 || highlight > 0) result.set(threadId, { total, highlight });
  });
  return result;
};

const sameUnreads = (a: RoomThreadUnreads | undefined, b: RoomThreadUnreads): boolean => {
  if (!a) return b.size === 0;
  if (a.size !== b.size) return false;
  return Array.from(b).every(([id, count]) => {
    const other = a.get(id);
    return other?.total === count.total && other.highlight === count.highlight;
  });
};

/** Keeps `threadUnreadsAtom` in step with every joined room's thread counts. */
export const useBindThreadUnreadsAtom = (mx: MatrixClient) => {
  const setUnreads = useSetAtom(threadUnreadsAtom);

  const refreshRoom = useCallback(
    (room: Room) => {
      const next = room.getMyMembership() === 'join' ? readRoomThreadUnreads(room) : new Map();
      setUnreads((prev) => {
        if (sameUnreads(prev.get(room.roomId), next)) return prev;
        const map = new Map(prev);
        if (next.size === 0) map.delete(room.roomId);
        else map.set(room.roomId, next);
        return map;
      });
    },
    [setUnreads],
  );

  const refreshAll = useCallback(() => {
    const map: ThreadUnreadsMap = new Map();
    mx.getRooms().forEach((room) => {
      if (room.getMyMembership() !== 'join') return;
      const unreads = readRoomThreadUnreads(room);
      if (unreads.size > 0) map.set(room.roomId, unreads);
    });
    setUnreads(map);
  }, [mx, setUnreads]);

  useSyncState(
    mx,
    useCallback(
      (state, prevState) => {
        if (
          (state === SyncState.Prepared && prevState === null) ||
          (state === SyncState.Syncing && prevState !== SyncState.Syncing)
        ) {
          refreshAll();
        }
      },
      [refreshAll],
    ),
  );

  useEffect(() => {
    // `UnreadNotifications` is not re-emitted on the client, so each room is
    // listened to on its own, including rooms that appear later.
    const listeners = new Map<Room, () => void>();

    const watch = (room: Room) => {
      if (listeners.has(room)) return;
      const listener = () => refreshRoom(room);
      listeners.set(room, listener);
      room.on(RoomEvent.UnreadNotifications, listener);
      room.on(RoomEvent.MyMembership, listener);
    };

    mx.getRooms().forEach(watch);
    refreshAll();

    const handleRoom = (room: Room) => {
      watch(room);
      refreshRoom(room);
    };
    mx.on(ClientEvent.Room, handleRoom);

    return () => {
      mx.removeListener(ClientEvent.Room, handleRoom);
      listeners.forEach((listener, room) => {
        room.removeListener(RoomEvent.UnreadNotifications, listener);
        room.removeListener(RoomEvent.MyMembership, listener);
      });
    };
  }, [mx, refreshRoom, refreshAll]);
};

const EMPTY: RoomThreadUnreads = new Map();

/** The unread threads of one room. Re-renders only when that room's counts change. */
export const useRoomThreadUnreads = (roomId: string): RoomThreadUnreads => {
  const roomAtom = useMemo(
    () => selectAtom(threadUnreadsAtom, (map) => map.get(roomId) ?? EMPTY),
    [roomId],
  );
  return useAtomValue(roomAtom);
};

/** One thread's unread counts, or undefined when it has none. */
export const useThreadUnread = (roomId: string, rootId: string): ThreadUnread | undefined =>
  useRoomThreadUnreads(roomId).get(rootId);
