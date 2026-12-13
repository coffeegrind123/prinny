import { describe, expect, it, vi } from 'vitest';
import { MatrixClient, MatrixEvent, ReceiptType, Room } from 'matrix-js-sdk';
import { ServerSupport } from 'matrix-js-sdk/lib/feature';
import { markAsRead, markAsUnread, markThreadAsRead } from './notifications';

// settings.ts reads localStorage when imported; the node test environment has none.
const settings = { threadRepliesInTimeline: true };
vi.mock('../state/settings', () => ({ getSettings: () => settings }));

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

type ThreadedEvent = MatrixEvent & { threadRootId?: string };

const threadedEvent = (id: string, threadRootId?: string): ThreadedEvent =>
  ({
    getId: () => id,
    getRoomId: () => '!t',
    isSending: () => false,
    getTs: () => 1,
    threadRootId,
  }) as unknown as ThreadedEvent;

/** A room whose newest event is a thread reply, on a server with or without threaded receipts. */
const threadClient = (support: ServerSupport) => {
  const events = [threadedEvent('$main'), threadedEvent('$reply', '$root')];
  const room = {
    roomId: '!t',
    getLiveTimeline: () => ({ getEvents: () => events }),
    getAccountData: () => undefined,
    getEventReadUpTo: () => null,
    findEventById: () => undefined,
  } as unknown as Room;
  return {
    getRoom: () => room,
    getUserId: () => '@me:x',
    canSupport: new Map([['ThreadUnreadNotifications', support]]),
    sendReadReceipt: vi.fn(async () => ({})),
    sendReceipt: vi.fn(async () => ({})),
    setRoomReadMarkers: vi.fn(async () => ({})),
    setRoomAccountData: vi.fn(async () => ({})),
  } as unknown as MatrixClient;
};

describe('markAsRead with threads', () => {
  it('reads everything unthreaded while thread replies are in the timeline', async () => {
    settings.threadRepliesInTimeline = true;
    const mx = threadClient(ServerSupport.Stable);
    await markAsRead(mx, '!t', false);
    expect(mx.setRoomReadMarkers).toHaveBeenCalledWith(
      '!t',
      '$reply',
      expect.objectContaining({ getId: expect.any(Function) }),
    );
    expect(mx.sendReceipt).not.toHaveBeenCalled();
  });

  it('reads only the main timeline while thread replies are hidden', async () => {
    settings.threadRepliesInTimeline = false;
    const mx = threadClient(ServerSupport.Stable);
    await markAsRead(mx, '!t', false);
    const [target, type, body] = vi.mocked(mx.sendReceipt).mock.calls[0];
    expect(target.getId()).toBe('$main');
    expect(type).toBe(ReceiptType.Read);
    expect(body).toEqual({ thread_id: 'main' });
    // The fully-read marker moves on its own call, without a receipt in it.
    expect(mx.setRoomReadMarkers).toHaveBeenCalledWith('!t', '$main');
    settings.threadRepliesInTimeline = true;
  });

  it('stays unthreaded on a server without threaded receipts', async () => {
    settings.threadRepliesInTimeline = false;
    const mx = threadClient(ServerSupport.Unsupported);
    await markAsRead(mx, '!t', false);
    expect(mx.sendReceipt).not.toHaveBeenCalled();
    expect(mx.setRoomReadMarkers).toHaveBeenCalledWith('!t', '$reply', expect.anything());
    settings.threadRepliesInTimeline = true;
  });
});

describe('markThreadAsRead', () => {
  it('scopes the receipt to the thread, once per reply', async () => {
    const mx = threadClient(ServerSupport.Stable);
    const reply = threadedEvent('$r1', '$root');
    await markThreadAsRead(mx, '$root', reply, true);
    await markThreadAsRead(mx, '$root', reply, true);
    expect(mx.sendReceipt).toHaveBeenCalledTimes(1);
    expect(mx.sendReceipt).toHaveBeenCalledWith(reply, ReceiptType.ReadPrivate, {
      thread_id: '$root',
    });
  });

  it('sends an unthreaded receipt where the server has no threaded ones', async () => {
    const mx = threadClient(ServerSupport.Unsupported);
    const reply = threadedEvent('$r2', '$root');
    await markThreadAsRead(mx, '$root', reply, false);
    expect(mx.sendReceipt).toHaveBeenCalledWith(reply, ReceiptType.Read, {});
  });
});
