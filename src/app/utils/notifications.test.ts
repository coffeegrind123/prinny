import { describe, expect, it, vi } from 'vitest';
import { MatrixClient, MatrixEvent, ReceiptType, Room } from 'matrix-js-sdk';
import { markAsUnread } from './notifications';

vi.mock('../state/readMarkers', () => ({
  rememberLocalReadTs: vi.fn(),
  rewindLocalReadTs: vi.fn(),
}));

const event = (id: string) =>
  ({ getId: () => id, isSending: () => false, getTs: () => 1 }) as unknown as MatrixEvent;

const fakeClient = () => {
  const events = [event('$a'), event('$b'), event('$c')];
  const room = {
    roomId: '!r',
    getLiveTimeline: () => ({ getEvents: () => events }),
    getAccountData: () => undefined,
  } as unknown as Room;
  return {
    getRoom: () => room,
    sendReadReceipt: vi.fn(async () => ({})),
    setRoomAccountData: vi.fn(async () => ({})),
  } as unknown as MatrixClient;
};

describe('markAsUnread', () => {
  it('rewinds a public receipt when receipts are public', async () => {
    const mx = fakeClient();
    await markAsUnread(mx, '!r', '$c', false);
    expect(mx.sendReadReceipt).toHaveBeenCalledWith(expect.anything(), ReceiptType.Read);
  });

  it('never sends a public receipt when receipts are private', async () => {
    const mx = fakeClient();
    await markAsUnread(mx, '!r', '$c', true);
    expect(mx.sendReadReceipt).toHaveBeenCalledWith(expect.anything(), ReceiptType.ReadPrivate);
    expect(mx.sendReadReceipt).not.toHaveBeenCalledWith(expect.anything(), ReceiptType.Read);
    expect(mx.setRoomAccountData).toHaveBeenCalledWith('!r', 'm.marked_unread', { unread: true });
  });
});
