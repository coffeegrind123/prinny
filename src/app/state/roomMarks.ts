import { useMemo } from 'react';
import { MatrixClient } from 'matrix-js-sdk';
import { AccountDataEvent } from '../../types/matrix/accountData';
import { getAccountData } from '../utils/room';
import { useAccountData } from '../hooks/useAccountData';

type RoomMarksContent = {
  /** roomId -> time (ms) the mark was made */
  rooms?: Record<string, number>;
};

type MarkType =
  | AccountDataEvent.PrinnyLeftRooms
  | AccountDataEvent.PrinnyAutoJoinSettled
  | AccountDataEvent.PrinnyPrivateReceiptSpaces;

const parseMarks = (content?: RoomMarksContent): Record<string, number> => {
  const rooms = content?.rooms;
  if (!rooms || typeof rooms !== 'object') return {};
  return Object.fromEntries(Object.entries(rooms).filter(([, ts]) => typeof ts === 'number'));
};

// Homeservers reject events over 64 KiB. Measured JSON size of the content:
// 800 v12 room ids (`!` + 43 chars) ~48.8 KB, 800 legacy ids on a 40-char
// server name ~61.6 KB. So cap the count, then also trim by encoded size in
// case the ids are longer still. Oldest marks go first.
const MAX_MARKS = 800;
const MAX_MARKS_BYTES = 60000;

const encodedSize = (rooms: Record<string, number>): number =>
  new TextEncoder().encode(JSON.stringify({ rooms })).length;

export const pruneMarks = (rooms: Record<string, number>): Record<string, number> => {
  const entries = Object.entries(rooms).sort(([, a], [, b]) => b - a);
  let kept = entries.slice(0, MAX_MARKS);
  while (kept.length > 0 && encodedSize(Object.fromEntries(kept)) > MAX_MARKS_BYTES) {
    kept = kept.slice(0, Math.floor(kept.length * 0.9));
  }
  return Object.fromEntries(kept);
};

/**
 * A set of rooms kept in one account data event, so every device sees it.
 *
 * Writes are serialised per set: setAccountData resolves once the sync echo has landed, so each
 * queued update reads the content the previous one wrote, and concurrent updates (a space and all
 * its rooms) can't overwrite each other.
 */
export const createRoomMarks = (type: MarkType) => {
  const get = (mx: MatrixClient): Record<string, number> =>
    parseMarks(getAccountData(mx, type)?.getContent());

  let queue: Promise<unknown> = Promise.resolve();

  const update = (
    mx: MatrixClient,
    change: (rooms: Record<string, number>) => Record<string, number> | undefined,
  ): Promise<unknown> => {
    queue = queue
      .catch(() => undefined)
      .then(() => {
        const rooms = change(get(mx));
        if (!rooms) return undefined;
        return mx.setAccountData(type, { rooms: pruneMarks(rooms) });
      });
    return queue;
  };

  const mark = (mx: MatrixClient, roomIds: string[]): Promise<unknown> =>
    update(mx, (rooms) => {
      if (roomIds.every((id) => id in rooms)) return undefined;
      const now = Date.now();
      return { ...rooms, ...Object.fromEntries(roomIds.map((id) => [id, now])) };
    });

  const unmark = (mx: MatrixClient, roomIds: string[]): Promise<unknown> =>
    update(mx, (rooms) => {
      if (!roomIds.some((id) => id in rooms)) return undefined;
      return Object.fromEntries(Object.entries(rooms).filter(([id]) => !roomIds.includes(id)));
    });

  const useMarks = (): Set<string> => {
    const event = useAccountData(type);
    return useMemo(
      () => new Set(Object.keys(parseMarks(event?.getContent<RoomMarksContent>()))),
      [event],
    );
  };

  return { get, mark, unmark, useMarks };
};
