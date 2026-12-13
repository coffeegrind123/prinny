import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'jotai';
import { enableMapSet } from 'immer';
import type { MatrixClient, Room } from 'matrix-js-sdk';
import {
  ARCHIVED_ROOM_TAG,
  archiveDirect,
  archivedDirectsAtom,
  archivedRoomsAtom,
  hasArchivedTag,
  unarchiveDirect,
  withRoom,
} from './archivedDirects';
import { mDirectAtom } from './mDirectList';
import { archivedToUnreadAtom, roomToUnreadAtom } from './room/roomToUnread';

// roomToUnread's binding hook reads this context; its module pulls in folds, which plain
// node tests cannot load. Only the atom is under test here.
vi.mock('../hooks/useRoomsNotificationPreferences', () => ({
  useRoomsNotificationPreferencesContext: vi.fn(),
}));

// The app turns this on at startup; the unread map's delete path needs it.
enableMapSet();

const MEOW_TAG = 'club.stablecat.pinniped.archived';

const room = (roomId: string, tags: Record<string, unknown>) =>
  ({ roomId, tags }) as unknown as Room;

const info = (roomId: string, total: number, highlight = 0) => ({
  roomId,
  total,
  highlight,
  marked: false,
});

const storeWith = (directs: string[], archived: string[]) => {
  const store = createStore();
  store.set(mDirectAtom, { type: 'INITIALIZE', rooms: new Set(directs) });
  store.set(archivedRoomsAtom, new Set(archived));
  return store;
};

describe('hasArchivedTag', () => {
  it('reads our tag and the meow fork tag', () => {
    expect(hasArchivedTag(room('!a', { [ARCHIVED_ROOM_TAG]: {} }))).toBe(true);
    expect(hasArchivedTag(room('!a', { [MEOW_TAG]: {} }))).toBe(true);
    expect(hasArchivedTag(room('!a', { 'm.favourite': {} }))).toBe(false);
    expect(hasArchivedTag(room('!a', {}))).toBe(false);
  });
});

describe('withRoom', () => {
  it('returns the same set when nothing changes', () => {
    const rooms = new Set(['!a']);
    expect(withRoom(rooms, '!a', true)).toBe(rooms);
    expect(withRoom(rooms, '!b', false)).toBe(rooms);
  });

  it('adds and removes without touching the original', () => {
    const rooms = new Set(['!a']);
    expect(withRoom(rooms, '!b', true)).toEqual(new Set(['!a', '!b']));
    expect(withRoom(rooms, '!a', false)).toEqual(new Set());
    expect(rooms).toEqual(new Set(['!a']));
  });
});

describe('archivedDirectsAtom', () => {
  it('lists only tagged rooms that m.direct lists', () => {
    const store = storeWith(['!dm1', '!dm2'], ['!dm1', '!group']);
    expect(store.get(archivedDirectsAtom)).toEqual(new Set(['!dm1']));
  });
});

describe('roomToUnreadAtom with archived DMs', () => {
  it('keeps archived DM unread out of the main map on reset', () => {
    const store = storeWith(['!dm1', '!dm2'], ['!dm1']);
    store.set(roomToUnreadAtom, {
      type: 'RESET',
      unreadInfos: [info('!dm1', 3, 1), info('!dm2', 2)],
    });

    expect(Array.from(store.get(roomToUnreadAtom).keys())).toEqual(['!dm2']);
    expect(store.get(archivedToUnreadAtom).get('!dm1')).toMatchObject({ total: 3, highlight: 1 });
  });

  it('routes a put for an archived DM to the archived map', () => {
    const store = storeWith(['!dm1'], ['!dm1']);
    store.set(roomToUnreadAtom, { type: 'RESET', unreadInfos: [] });
    store.set(roomToUnreadAtom, { type: 'PUT', unreadInfo: info('!dm1', 1) });

    expect(store.get(roomToUnreadAtom).has('!dm1')).toBe(false);
    expect(store.get(archivedToUnreadAtom).get('!dm1')?.total).toBe(1);
  });

  it('skips a put that changes nothing', () => {
    const store = storeWith(['!dm1'], ['!dm1']);
    store.set(roomToUnreadAtom, { type: 'PUT', unreadInfo: info('!dm1', 1) });
    const before = store.get(archivedToUnreadAtom);
    store.set(roomToUnreadAtom, { type: 'PUT', unreadInfo: info('!dm1', 1) });
    expect(store.get(archivedToUnreadAtom)).toBe(before);
  });

  it('deletes from whichever map holds the room', () => {
    const store = storeWith(['!dm1', '!dm2'], ['!dm1']);
    store.set(roomToUnreadAtom, {
      type: 'RESET',
      unreadInfos: [info('!dm1', 1), info('!dm2', 1)],
    });
    store.set(roomToUnreadAtom, { type: 'DELETE', roomId: '!dm1' });
    store.set(roomToUnreadAtom, { type: 'DELETE', roomId: '!dm2' });

    expect(store.get(archivedToUnreadAtom).size).toBe(0);
    expect(store.get(roomToUnreadAtom).size).toBe(0);
  });

  it('moves unread back on a reset after unarchiving', () => {
    const store = storeWith(['!dm1'], ['!dm1']);
    store.set(roomToUnreadAtom, { type: 'RESET', unreadInfos: [info('!dm1', 4)] });
    store.set(archivedRoomsAtom, new Set());
    store.set(roomToUnreadAtom, { type: 'RESET', unreadInfos: [info('!dm1', 4)] });

    expect(store.get(roomToUnreadAtom).get('!dm1')?.total).toBe(4);
    expect(store.get(archivedToUnreadAtom).size).toBe(0);
  });
});

describe('archiveDirect / unarchiveDirect', () => {
  const client = (tags: Record<string, unknown>) => {
    const setRoomTag = vi.fn(async () => ({}));
    const deleteRoomTag = vi.fn(async () => ({}));
    const mx = {
      getRoom: () => room('!dm', tags),
      setRoomTag,
      deleteRoomTag,
    } as unknown as MatrixClient;
    return { mx, setRoomTag, deleteRoomTag };
  };

  it('archives with our tag', async () => {
    const { mx, setRoomTag } = client({});
    await archiveDirect(mx, '!dm');
    expect(setRoomTag).toHaveBeenCalledWith('!dm', ARCHIVED_ROOM_TAG, {});
  });

  it('removes every archived tag the room carries', async () => {
    const { mx, deleteRoomTag } = client({ [ARCHIVED_ROOM_TAG]: {}, [MEOW_TAG]: {} });
    await unarchiveDirect(mx, '!dm');
    expect(deleteRoomTag.mock.calls).toEqual([
      ['!dm', ARCHIVED_ROOM_TAG],
      ['!dm', MEOW_TAG],
    ]);
  });

  it('removes only the meow tag when that is the one present', async () => {
    const { mx, deleteRoomTag } = client({ [MEOW_TAG]: {} });
    await unarchiveDirect(mx, '!dm');
    expect(deleteRoomTag.mock.calls).toEqual([['!dm', MEOW_TAG]]);
  });

  // Conduit and its forks keep a room's tags as one m.tag object and delete a
  // tag by reading it, dropping the key and writing it back. Two deletes in
  // flight together each write back the other's tag, so one survives.
  it('leaves no tag behind on a server that rewrites the whole tag object', async () => {
    const stored: Record<string, unknown> = { [ARCHIVED_ROOM_TAG]: {}, [MEOW_TAG]: {} };
    const deleteRoomTag = vi.fn(async (_roomId: string, tag: string) => {
      const { [tag]: _removed, ...rest } = { ...stored };
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
      Object.keys(stored).forEach((key) => delete stored[key]);
      Object.assign(stored, rest);
      return {};
    });
    const mx = {
      getRoom: () => room('!dm', { ...stored }),
      deleteRoomTag,
    } as unknown as MatrixClient;

    await unarchiveDirect(mx, '!dm');

    expect(stored).toEqual({});
  });
});
