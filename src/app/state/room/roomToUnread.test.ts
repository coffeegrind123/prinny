import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'jotai';
import { enableMapSet } from 'immer';
import { roomToParentsAtom } from './roomToParents';
import { getTotalUnread, roomToUnreadAtom } from './roomToUnread';

// Imports `folds`, which only the bundler resolves; the atoms do not use it.
vi.mock('../../hooks/useRoomsNotificationPreferences', () => ({
  useRoomsNotificationPreferencesContext: vi.fn(),
}));

enableMapSet();

const unread = (roomId: string, total: number, highlight = 0) => ({
  roomId,
  total,
  highlight,
  marked: false,
});

// Root lists the subspace S and the room R1; S lists R2. The room `!top` is in no space.
const seed = () => {
  const store = createStore();
  store.set(roomToParentsAtom, { type: 'PUT', parent: '!root', children: ['!s', '!r1'] });
  store.set(roomToParentsAtom, { type: 'PUT', parent: '!s', children: ['!r2'] });
  store.set(roomToUnreadAtom, {
    type: 'RESET',
    unreadInfos: [unread('!r1', 2), unread('!r2', 3, 1), unread('!top', 4)],
  });
  return store;
};

describe('getTotalUnread', () => {
  it('counts a room once however many spaces are above it', () => {
    expect(getTotalUnread(seed().get(roomToUnreadAtom))).toEqual({ total: 9, highlight: 1 });
  });

  it('follows a new message and a read room', () => {
    const store = seed();
    store.set(roomToUnreadAtom, { type: 'PUT', unreadInfo: unread('!r2', 5, 1) });
    store.set(roomToUnreadAtom, { type: 'DELETE', roomId: '!r1' });
    expect(getTotalUnread(store.get(roomToUnreadAtom))).toEqual({ total: 9, highlight: 1 });
  });
});
