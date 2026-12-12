import { MatrixClient } from 'matrix-js-sdk';
import { RoomToParents, StateEvent } from '../../types/matrix/room';
import { getOrphanParents, getStateEvent, guessPerfectParent } from './room';

/** Where a room comes from; tells rooms with the same name apart */
export type RoomOrigin =
  { type: 'space'; spaceId: string } | { type: 'creator'; userId: string } | { type: 'unknown' };

/** The room's main top-level space among the joined ones, else whoever created it */
export const getRoomOrigin = (
  mx: MatrixClient,
  roomToParents: RoomToParents,
  roomId: string,
): RoomOrigin => {
  const spaces = getOrphanParents(roomToParents, roomId);
  // no best guess when several spaces share no admins with the room; any of them still helps
  const spaceId = guessPerfectParent(mx, roomId, spaces) ?? spaces[0];
  if (spaceId) {
    return { type: 'space', spaceId };
  }

  const room = mx.getRoom(roomId);
  const userId = room && getStateEvent(room, StateEvent.RoomCreate)?.getSender();
  return userId ? { type: 'creator', userId } : { type: 'unknown' };
};
