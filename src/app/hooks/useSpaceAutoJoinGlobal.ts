import { useCallback, useEffect, useMemo, useRef } from 'react';
import { RoomEvent } from 'matrix-js-sdk';
import { useAtomValue } from 'jotai';
import { useMatrixClient } from './useMatrixClient';
import { useForceUpdate } from './useForceUpdate';
import { useStateEventCallback } from './useStateEventCallback';
import { allRoomsAtom } from '../state/room-list/roomList';
import { spaceRoomsAtom } from '../state/spaceRooms';
import { useOrphanSpaces, useSpaces } from '../state/hooks/roomList';
import { useSidebarItems } from './useSidebarItems';
import { roomToParentsAtom } from '../state/room/roomToParents';
import {
  Membership,
  MSpaceChildContent,
  SpaceAutoJoinContent,
  StateEvent,
} from '../../types/matrix/room';
import { getStateEvent, getStateEvents, isValidChild } from '../utils/room';
import { isRoomId, rateLimitedActions } from '../utils/matrix';
import { markRoomsLeft, unmarkRoomsLeft, useLeftRooms } from '../state/leftRooms';
import { markAutoJoinSettled, useAutoJoinSettled } from '../state/autoJoinSettled';
import { useAutoJoinPrefs } from '../state/autoJoin';
import { autoJoinsSpace } from '../utils/spaceAutoJoin';

type RoomToJoin = {
  roomId: string;
  via: string[];
};

/**
 * Globally auto-joins the child rooms (and subspaces) of every space the
 * user's auto-join preference selects (see `utils/spaceAutoJoin.ts`): all
 * spaces, only those whose `app.prinny.space.auto_join` state event asks, or
 * none, with per-space choices on top.
 *
 * Unlike the old lobby-only hook, this runs as soon as the auto-join data is
 * received from the server, without the user having to open the space lobby.
 *
 * Runs reactively: it re-scans whenever the relevant state changes, including
 * when a `SpaceAutoJoin` or `m.space.child` event arrives, when a room is
 * joined (so newly-joined subspaces are recursed into), or when the sidebar
 * pin list changes.
 *
 * Subspaces are joined too, unless they are pinned to the sidebar. Pinned
 * subspaces are skipped entirely (neither joined nor recursed into), leaving
 * them for the user to manage manually. Joining a subspace enables discovery
 * of its own children, which are picked up on the next scan.
 *
 * Already-attempted rooms are tracked for the lifetime of the hook so we don't
 * hammer the homeserver with duplicate join requests. Rooms that fail to join
 * (e.g. invite-only) stay attempted and can still be joined manually from the
 * lobby.
 *
 * Rooms the user left are never joined back: every leave is recorded in
 * `app.prinny.left_rooms` account data (see `state/leftRooms.ts`), so this
 * holds across restarts and devices, and the mark is dropped on a rejoin.
 * That only sees leaves while Prinny runs; a room left on another client
 * before a fresh login is not even known. So every room this joins, or finds
 * joined, is also marked settled (`app.prinny.auto_join_settled`), and a
 * settled room we are not in is never joined again.
 */
export const useSpaceAutoJoinGlobal = () => {
  const mx = useMatrixClient();
  const autoJoinPrefs = useAutoJoinPrefs();
  const spaces = useSpaces(mx, allRoomsAtom);
  const spaceRooms = useAtomValue(spaceRoomsAtom);
  const roomToParents = useAtomValue(roomToParentsAtom);
  const orphanSpaces = useOrphanSpaces(mx, allRoomsAtom, roomToParents);
  const [sidebarItems] = useSidebarItems(orphanSpaces);
  const leftRooms = useLeftRooms();
  const settledRooms = useAutoJoinSettled();
  const attemptedRef = useRef<Set<string>>(new Set());
  const [updateCount, forceUpdate] = useForceUpdate();

  const leftRoomsRef = useRef(leftRooms);
  leftRoomsRef.current = leftRooms;

  // Record every leave, not only those made through our own prompts: a room
  // left on another client, or a kick, must not be auto-joined back either.
  // The account-data mark arrives a sync later, so the room also goes into
  // attemptedRef at once, before the leave re-renders the room list and
  // re-runs the scan below.
  useEffect(() => {
    const handleMembership = (room: { roomId: string }, membership: string, prev?: string) => {
      const marked = leftRoomsRef.current.has(room.roomId);
      if (prev === Membership.Join && membership === Membership.Leave) {
        attemptedRef.current.add(room.roomId);
        if (!marked) markRoomsLeft(mx, [room.roomId]).catch(() => undefined);
      } else if (membership === Membership.Join && prev !== Membership.Join && marked) {
        unmarkRoomsLeft(mx, [room.roomId]).catch(() => undefined);
      }
    };
    mx.on(RoomEvent.MyMembership, handleMembership);
    return () => {
      mx.removeListener(RoomEvent.MyMembership, handleMembership);
    };
  }, [mx]);

  // Re-scan when SpaceAutoJoin or m.space.child events arrive.
  useStateEventCallback(
    mx,
    useCallback(
      (event) => {
        const type = event.getType();
        if (type === StateEvent.SpaceAutoJoin || type === StateEvent.SpaceChild) {
          forceUpdate();
        }
      },
      [forceUpdate],
    ),
  );

  // Entry-point spaces whose children should be auto-joined. The space's own
  // event only counts in "requested" mode: it can never arm auto-join by
  // itself, because anyone with state power in a space could then make every
  // member's client join rooms of their choosing via attacker-supplied `via`.
  const autoJoinSpaces = useMemo(() => {
    const set = new Set<string>();
    spaces.forEach((spaceId) => {
      const room = mx.getRoom(spaceId);
      if (!room) return;
      const evt = getStateEvent(room, StateEvent.SpaceAutoJoin);
      const requested = evt?.getContent<SpaceAutoJoinContent>().auto_join === true;
      if (autoJoinsSpace(autoJoinPrefs, spaceId, requested)) {
        set.add(spaceId);
      }
    });
    return set;
    // updateCount triggers recompute when state events arrive
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mx, spaces, autoJoinPrefs, updateCount]);

  // Spaces visible in the sidebar (pinned). Pinned subspaces are skipped so
  // the user can manage them manually.
  const pinnedSpaces = useMemo(() => {
    const set = new Set<string>();
    sidebarItems.forEach((item) => {
      if (typeof item === 'string') {
        set.add(item);
      } else {
        item.content.forEach((id) => set.add(id));
      }
    });
    return set;
  }, [sidebarItems]);

  useEffect(() => {
    if (autoJoinSpaces.size === 0) return;

    const roomsToJoin: RoomToJoin[] = [];
    const nowSettled: string[] = [];
    const visited = new Set<string>();
    const attempted = attemptedRef.current;

    const collect = (spaceId: string) => {
      if (visited.has(spaceId)) return;
      visited.add(spaceId);

      const space = mx.getRoom(spaceId);
      if (!space) return;
      const childEvents = getStateEvents(space, StateEvent.SpaceChild);

      childEvents.forEach((childEvent) => {
        if (!isValidChild(childEvent)) return;
        const childId = childEvent.getStateKey();
        if (!childId || !isRoomId(childId)) return;

        const childRoom = mx.getRoom(childId);
        const joined = childRoom?.getMyMembership() === Membership.Join;
        const isSpace = childRoom?.isSpaceRoom() || spaceRooms.has(childId);

        if (!joined && (leftRooms.has(childId) || settledRooms.has(childId))) return;
        if (joined && !settledRooms.has(childId)) nowSettled.push(childId);

        if (isSpace) {
          // Skip pinned subspaces entirely: don't join them and don't recurse
          // into them, leaving them for the user to manage manually.
          if (pinnedSpaces.has(childId)) return;
          // "Never" on a subspace holds even under a parent that auto-joins.
          if (autoJoinPrefs.spaces[childId] === false) return;

          if (joined) {
            // Recurse into joined, non-pinned subspaces so their children
            // get joined too.
            collect(childId);
          } else if (!attempted.has(childId)) {
            const content = childEvent.getContent<MSpaceChildContent>();
            roomsToJoin.push({ roomId: childId, via: content.via });
            attempted.add(childId);
          }
          return;
        }

        // Regular room child.
        if (joined || attempted.has(childId)) return;
        const content = childEvent.getContent<MSpaceChildContent>();
        roomsToJoin.push({ roomId: childId, via: content.via });
        attempted.add(childId);
      });
    };

    autoJoinSpaces.forEach(collect);

    if (nowSettled.length > 0) {
      markAutoJoinSettled(mx, nowSettled).catch(() => undefined);
    }
    if (roomsToJoin.length === 0) return;

    rateLimitedActions(roomsToJoin, async (item) => {
      try {
        await mx.joinRoom(item.roomId, { viaServers: item.via });
        await markAutoJoinSettled(mx, [item.roomId]);
      } catch {
        // Swallowed: rateLimitedActions only retries on 429.
        // The room stays in attemptedRef so we don't retry automatically.
        // Users can still join manually via the lobby Join button.
      }
    });
  }, [mx, autoJoinSpaces, autoJoinPrefs, spaceRooms, pinnedSpaces, leftRooms, settledRooms]);
};
