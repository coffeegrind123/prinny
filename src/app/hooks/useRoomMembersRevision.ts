import { useEffect, useState } from 'react';
import { Room, RoomStateEvent } from 'matrix-js-sdk';

/**
 * A number that changes when a member of the room does: name, avatar, membership or power. For
 * memoized UI that reads members straight from the room. `enabled: false` never listens.
 */
export const useRoomMembersRevision = (room: Room, enabled = true): number => {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    const handleMembers = () => setRevision((n) => n + 1);
    room.on(RoomStateEvent.Members, handleMembers);
    return () => {
      room.removeListener(RoomStateEvent.Members, handleMembers);
    };
  }, [room, enabled]);

  return revision;
};
