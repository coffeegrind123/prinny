import { MatrixClient } from 'matrix-js-sdk';
import { AccountDataEvent } from '../../types/matrix/accountData';
import { createRoomMarks } from './roomMarks';

const leftRoomMarks = createRoomMarks(AccountDataEvent.PrinnyLeftRooms);

export const getLeftRooms = (mx: MatrixClient): Record<string, number> => leftRoomMarks.get(mx);

/**
 * Records rooms the user left, so space auto-join never joins them back.
 * Kept in account data so every device honours it.
 */
export const markRoomsLeft = (mx: MatrixClient, roomIds: string[]): Promise<unknown> =>
  leftRoomMarks.mark(mx, roomIds);

/** Forgets leaves, once the user has joined the room again. */
export const unmarkRoomsLeft = (mx: MatrixClient, roomIds: string[]): Promise<unknown> =>
  leftRoomMarks.unmark(mx, roomIds);

/**
 * Leaves a room, recording the leave first: the leave's sync can re-run
 * auto-join before a mark written afterwards has come back.
 */
export const leaveRoomExplicitly = async (mx: MatrixClient, roomId: string): Promise<void> => {
  await markRoomsLeft(mx, [roomId]);
  try {
    await mx.leave(roomId);
  } catch (err) {
    // The leave didn't happen, so don't keep a mark that would block auto-join.
    await unmarkRoomsLeft(mx, [roomId]).catch(() => undefined);
    throw err;
  }
};

export const useLeftRooms = (): Set<string> => leftRoomMarks.useMarks();
