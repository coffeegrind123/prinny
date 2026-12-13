import { MatrixClient } from 'matrix-js-sdk';
import { AccountDataEvent } from '../../types/matrix/accountData';
import { RoomToParents } from '../../types/matrix/room';
import { getAllParents } from '../utils/room';
import { createRoomMarks } from './roomMarks';

const spaces = createRoomMarks(AccountDataEvent.PrinnyPrivateReceiptSpaces);

/** Spaces whose rooms (subspaces included) get private read receipts. Synced via account data. */
export const usePrivateReceiptSpaces = spaces.useMarks;

/** The marked spaces as they are now; for code that reads them once rather than rendering them. */
export const getPrivateReceiptSpaces = (mx: MatrixClient): Set<string> =>
  new Set(Object.keys(spaces.get(mx)));

export const setSpacePrivateReceipts = (
  mx: MatrixClient,
  spaceId: string,
  isPrivate: boolean,
): Promise<unknown> => (isPrivate ? spaces.mark(mx, [spaceId]) : spaces.unmark(mx, [spaceId]));

/**
 * Whether a room's read receipt goes out as private: everywhere with `hideReadReceipts`, otherwise
 * when any space above the room is marked.
 */
export const isReceiptPrivate = (
  roomId: string,
  hideReadReceipts: boolean,
  privateSpaces: ReadonlySet<string>,
  roomToParents: RoomToParents,
): boolean => {
  if (hideReadReceipts) {
    return true;
  }
  if (privateSpaces.size === 0) {
    return false;
  }
  return Array.from(getAllParents(roomToParents, roomId)).some((id) => privateSpaces.has(id));
};
