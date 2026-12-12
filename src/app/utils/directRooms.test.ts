import { describe, expect, it, vi } from 'vitest';
import type { MatrixClient, Room } from 'matrix-js-sdk';
import { addRoomIdToMDirect, getDMRoomFor } from './matrix';

const room = (roomId: string, opts: { loaded: string[]; joinedCount: number }) =>
  ({
    roomId,
    getMyMembership: () => 'join',
    hasEncryptionStateEvent: () => true,
    getMembers: () => opts.loaded.map((userId) => ({ userId })),
    getJoinedMemberCount: () => opts.joinedCount,
    getMember: (userId: string) => (opts.loaded.includes(userId) ? { userId } : null),
  }) as unknown as Room;

const client = (rooms: Room[], direct: unknown) =>
  ({
    getAccountData: () => ({ getContent: () => direct }),
    setAccountData: vi.fn().mockResolvedValue({}),
    getRooms: () => rooms,
    getRoom: (id: string) => rooms.find((r) => r.roomId === id) ?? null,
  }) as unknown as MatrixClient & { setAccountData: ReturnType<typeof vi.fn> };

describe('getDMRoomFor without an m.direct entry', () => {
  it('does not take a big room whose members are not loaded yet for a DM', () => {
    // Lazy-loaded members: only us and the person are loaded in a 500-member room.
    const big = room('!big', { loaded: ['@me:x.org', '@bob:x.org'], joinedCount: 500 });
    expect(getDMRoomFor(client([big], {}), '@bob:x.org')).toBeUndefined();
  });

  it('still finds an untagged two-person room', () => {
    const dm = room('!dm', { loaded: ['@me:x.org', '@bob:x.org'], joinedCount: 2 });
    expect(getDMRoomFor(client([dm], {}), '@bob:x.org')?.roomId).toBe('!dm');
  });
});

describe('addRoomIdToMDirect', () => {
  it('tolerates m.direct values that are not lists', async () => {
    const mx = client([], { '@alice:x.org': 'garbage', '@carol:x.org': ['!c'] });
    await addRoomIdToMDirect(mx, '!dm', '@bob:x.org');
    expect(mx.setAccountData).toHaveBeenCalledWith('m.direct', {
      '@carol:x.org': ['!c'],
      '@bob:x.org': ['!dm'],
    });
  });
});
