import { describe, expect, it, vi } from 'vitest';
import { MatrixClient } from 'matrix-js-sdk';
import { isReceiptPrivate, setSpacePrivateReceipts } from './privateReceiptSpaces';
import { RoomToParents } from '../../types/matrix/room';

// !room is in !sub, which is in !top; !both is in !top and !other; !dm has no space.
const parents: RoomToParents = new Map([
  ['!sub', new Set(['!top'])],
  ['!room', new Set(['!sub'])],
  ['!both', new Set(['!top', '!other'])],
]);

describe('isReceiptPrivate', () => {
  it('is public when nothing is hidden', () => {
    expect(isReceiptPrivate('!room', false, new Set(), parents)).toBe(false);
  });

  it('is private everywhere with the global setting', () => {
    expect(isReceiptPrivate('!dm', true, new Set(), parents)).toBe(true);
  });

  it('is private in a marked space and its subspaces', () => {
    expect(isReceiptPrivate('!sub', false, new Set(['!top']), parents)).toBe(true);
    expect(isReceiptPrivate('!room', false, new Set(['!top']), parents)).toBe(true);
  });

  it('stays public above the marked space', () => {
    expect(isReceiptPrivate('!top', false, new Set(['!sub']), parents)).toBe(false);
  });

  it('is private when any of several parent spaces is marked', () => {
    expect(isReceiptPrivate('!both', false, new Set(['!other']), parents)).toBe(true);
  });

  it('stays public outside every marked space', () => {
    expect(isReceiptPrivate('!dm', false, new Set(['!top']), parents)).toBe(false);
    expect(isReceiptPrivate('!both', false, new Set(['!elsewhere']), parents)).toBe(false);
  });

  it('survives a parent cycle', () => {
    const cyclic: RoomToParents = new Map([
      ['!a', new Set(['!b'])],
      ['!b', new Set(['!a'])],
    ]);
    expect(isReceiptPrivate('!a', false, new Set(['!x']), cyclic)).toBe(false);
    expect(isReceiptPrivate('!a', false, new Set(['!b']), cyclic)).toBe(true);
  });
});

describe('setSpacePrivateReceipts', () => {
  const fakeClient = () => {
    let rooms: Record<string, number> = {};
    const mx = {
      getAccountData: () => ({ getContent: () => ({ rooms }) }),
      setAccountData: vi.fn(async (_t: string, content: { rooms: Record<string, number> }) => {
        rooms = content.rooms;
      }),
    } as unknown as MatrixClient;
    return { mx, stored: () => Object.keys(rooms) };
  };

  it('marks and unmarks a space under the app.prinny key', async () => {
    const { mx, stored } = fakeClient();
    await setSpacePrivateReceipts(mx, '!top', true);
    expect(stored()).toEqual(['!top']);
    expect(vi.mocked(mx.setAccountData).mock.calls[0][0]).toBe('app.prinny.private_receipt_spaces');
    await setSpacePrivateReceipts(mx, '!top', false);
    expect(stored()).toEqual([]);
  });
});
