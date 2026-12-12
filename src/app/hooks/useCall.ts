import { Room, RoomStateEvent } from 'matrix-js-sdk';
import {
  MatrixRTCSession,
  MatrixRTCSessionEvent,
  MatrixRTCSessionEventHandlerMap,
} from 'matrix-js-sdk/lib/matrixrtc/MatrixRTCSession';
import { CallMembership } from 'matrix-js-sdk/lib/matrixrtc/CallMembership';
import { useEffect, useState } from 'react';
import { MatrixRTCSessionManagerEvents } from 'matrix-js-sdk/lib/matrixrtc/MatrixRTCSessionManager';
import { useMatrixClient } from './useMatrixClient';
import { getSpaceChildren } from '../utils/room';
import { hasActiveCallMembership } from '../utils/callMembers';

/**
 * We lazy-load members, and the SDK drops the call membership of anyone whose
 * join it has not loaded ("not in the room"), so a call could show without
 * the people already in it. While a room has someone in a call, load its
 * members; the session recalculates on RoomStateEvent.Members. Rooms whose
 * call memberships are all left are skipped: this runs for every room in the
 * nav, and loading a large room's member list costs a request.
 */
const useLoadMembersForCall = (room: Room) => {
  useEffect(() => {
    const loadIfInCall = () => {
      if (!hasActiveCallMembership(room)) return;
      room.loadMembersIfNeeded().catch(() => undefined);
    };
    loadIfInCall();
    room.on(RoomStateEvent.Events, loadIfInCall);
    return () => {
      room.off(RoomStateEvent.Events, loadIfInCall);
    };
  }, [room]);
};

export const useCallSession = (room: Room): MatrixRTCSession => {
  const mx = useMatrixClient();
  useLoadMembersForCall(room);

  const [session, setSession] = useState(mx.matrixRTC.getRoomSession(room));

  useEffect(() => {
    const start = (roomId: string) => {
      if (roomId !== room.roomId) return;
      setSession(mx.matrixRTC.getRoomSession(room));
    };
    const end = (roomId: string) => {
      if (roomId !== room.roomId) return;
      setSession(mx.matrixRTC.getRoomSession(room));
    };
    mx.matrixRTC.on(MatrixRTCSessionManagerEvents.SessionStarted, start);
    mx.matrixRTC.on(MatrixRTCSessionManagerEvents.SessionEnded, end);
    return () => {
      mx.matrixRTC.off(MatrixRTCSessionManagerEvents.SessionStarted, start);
      mx.matrixRTC.off(MatrixRTCSessionManagerEvents.SessionEnded, end);
    };
  }, [mx, room]);

  return session;
};

export const useCallMembersChange = (
  session: MatrixRTCSession,
  callback: (members: CallMembership[]) => void,
): void => {
  useEffect(() => {
    const handleMembershipsChange: MatrixRTCSessionEventHandlerMap[MatrixRTCSessionEvent.MembershipsChanged] =
      (oldestMembership, newMemberships) => {
        callback(newMemberships);
      };

    session.on(MatrixRTCSessionEvent.MembershipsChanged, handleMembershipsChange);
    return () => {
      session.removeListener(MatrixRTCSessionEvent.MembershipsChanged, handleMembershipsChange);
    };
  }, [session, callback]);
};

export const useCallMembers = (session: MatrixRTCSession): CallMembership[] => {
  const [memberships, setMemberships] = useState<CallMembership[]>(session.memberships);

  useCallMembersChange(session, setMemberships);

  return memberships;
};

export const useSpaceHasCall = (space: Room): boolean => {
  const mx = useMatrixClient();
  const [hasCall, setHasCall] = useState(false);

  useEffect(() => {
    // The children are read on every check, not once: rooms join and leave the space.
    const hasLocalCall = () =>
      getSpaceChildren(space).some((roomId) => {
        const room = mx.getRoom(roomId);
        if (!room) return false;
        return mx.matrixRTC.getRoomSession(room).memberships.length > 0;
      });

    // MatrixRTC sessions are built from synced state for every joined room,
    // so no per-room /state download is needed. That download ran for every
    // child at mount, and the server refuses it (403) for most unjoined ones.
    const check = () => setHasCall(hasLocalCall());

    mx.matrixRTC.on(MatrixRTCSessionManagerEvents.SessionStarted, check);
    mx.matrixRTC.on(MatrixRTCSessionManagerEvents.SessionEnded, check);
    space.on(RoomStateEvent.Events, check);

    check();

    return () => {
      mx.matrixRTC.off(MatrixRTCSessionManagerEvents.SessionStarted, check);
      mx.matrixRTC.off(MatrixRTCSessionManagerEvents.SessionEnded, check);
      space.off(RoomStateEvent.Events, check);
    };
  }, [mx, space]);

  return hasCall;
};
