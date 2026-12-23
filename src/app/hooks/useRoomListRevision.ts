import { useCallback, useEffect, useMemo, useState } from 'react';
import { MatrixClient, Room, RoomEvent } from 'matrix-js-sdk';
import { StateEvent } from '../../types/matrix/room';
import { useStateEventCallback } from './useStateEventCallback';

/**
 * A number that changes when one of `roomIds` is renamed or gets another main address: what a
 * room list sorts by and links to, but reads straight from the room.
 */
export const useRoomListRevision = (mx: MatrixClient, roomIds: string[]): number => {
  const [revision, setRevision] = useState(0);
  const listed = useMemo(() => new Set(roomIds), [roomIds]);

  useEffect(() => {
    const handleName = (room: Room) => {
      if (listed.has(room.roomId)) setRevision((n) => n + 1);
    };
    mx.on(RoomEvent.Name, handleName);
    return () => {
      mx.removeListener(RoomEvent.Name, handleName);
    };
  }, [mx, listed]);

  useStateEventCallback(
    mx,
    useCallback(
      (mEvent) => {
        if (mEvent.getType() !== StateEvent.RoomCanonicalAlias) return;
        if (listed.has(mEvent.getRoomId() ?? '')) setRevision((n) => n + 1);
      },
      [listed],
    ),
  );

  return revision;
};
