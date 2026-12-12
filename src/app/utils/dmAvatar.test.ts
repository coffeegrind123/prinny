import { describe, expect, it } from 'vitest';
import type { Room } from 'matrix-js-sdk';
import { getDirectRoomAvatarMxc } from './room';

const room = (opts: { joined: number; roomAvatar?: string; fallback?: string }) =>
  ({
    getJoinedMemberCount: () => opts.joined,
    getMxcAvatarUrl: () => opts.roomAvatar ?? null,
    getAvatarFallbackMember: () =>
      opts.fallback ? { getMxcAvatarUrl: () => opts.fallback } : undefined,
  }) as unknown as Room;

describe('getDirectRoomAvatarMxc', () => {
  it("shows the other person's picture in a one-to-one chat", () => {
    expect(
      getDirectRoomAvatarMxc(room({ joined: 2, roomAvatar: 'mxc://r', fallback: 'mxc://p' })),
    ).toBe('mxc://p');
  });

  it("falls back to the room's icon when the person has no picture", () => {
    expect(getDirectRoomAvatarMxc(room({ joined: 2, roomAvatar: 'mxc://r' }))).toBe('mxc://r');
  });

  it("shows a group chat's own icon, never one member's picture", () => {
    // With lazy-loaded members the SDK can still offer a member as the fallback.
    expect(
      getDirectRoomAvatarMxc(room({ joined: 3, roomAvatar: 'mxc://r', fallback: 'mxc://p' })),
    ).toBe('mxc://r');
    expect(getDirectRoomAvatarMxc(room({ joined: 3, fallback: 'mxc://p' }))).toBeUndefined();
  });
});
