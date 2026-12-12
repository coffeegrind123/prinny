import { describe, expect, it } from 'vitest';
import { MatrixClient } from 'matrix-js-sdk';
import { getRoomOrigin } from './roomOrigin';
import { RoomToParents } from '../../types/matrix/room';

type FakeRoom = { creator: string; admins?: string[] };

// only the create and power level events are read
const fakeClient = (rooms: Record<string, FakeRoom>) =>
  ({
    getRoom: (roomId: string) => {
      const room = rooms[roomId];
      if (!room) return null;
      const events: Record<string, unknown> = {
        'm.room.create': { getSender: () => room.creator, getContent: () => ({}) },
        'm.room.power_levels': {
          getContent: () => ({
            users: Object.fromEntries((room.admins ?? []).map((userId) => [userId, 100])),
          }),
        },
      };
      return {
        getLiveTimeline: () => ({
          getState: () => ({ getStateEvents: (type: string) => events[type] }),
        }),
      };
    },
  }) as unknown as MatrixClient;

const parents = (links: Record<string, string[]>): RoomToParents =>
  new Map(Object.entries(links).map(([child, ids]) => [child, new Set(ids)]));

describe('getRoomOrigin', () => {
  const mx = fakeClient({
    '!room': { creator: '@alice:x' },
    '!other': { creator: '@bob:x' },
    '!ours': { creator: '@alice:x' },
  });

  it('names the top-level space, not the subspace in between', () => {
    const roomToParents = parents({ '!room': ['!sub'], '!sub': ['!other'] });

    expect(getRoomOrigin(mx, roomToParents, '!room')).toEqual({
      type: 'space',
      spaceId: '!other',
    });
  });

  it('prefers the space run by the same people', () => {
    const roomToParents = parents({ '!room': ['!other', '!ours'] });

    expect(getRoomOrigin(mx, roomToParents, '!room')).toEqual({ type: 'space', spaceId: '!ours' });
  });

  it('still names a space when none is run by the same people', () => {
    const roomToParents = parents({ '!room': ['!other', '!another'] });

    expect(getRoomOrigin(mx, roomToParents, '!room')).toEqual({
      type: 'space',
      spaceId: '!other',
    });
  });

  it('falls back to the creator for a room in no space', () => {
    expect(getRoomOrigin(mx, parents({}), '!room')).toEqual({
      type: 'creator',
      userId: '@alice:x',
    });
  });

  it('is unknown for a room without a create event', () => {
    expect(getRoomOrigin(mx, parents({}), '!gone')).toEqual({ type: 'unknown' });
  });
});
