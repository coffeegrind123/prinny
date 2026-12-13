import { describe, expect, it } from 'vitest';
import type { MatrixEvent } from 'matrix-js-sdk';
import {
  MAIN_THREAD_ID,
  isThreadReply,
  mergeThreadItems,
  receiptThreadId,
  sumThreadUnreads,
  threadActivityTs,
  threadRootPreview,
  unreadAfterThreadedReceipts,
} from './threads';

const event = (id: string, threadRootId?: string): MatrixEvent =>
  ({ getId: () => id, threadRootId }) as unknown as MatrixEvent;

describe('isThreadReply', () => {
  it('is true only for replies inside a thread', () => {
    expect(isThreadReply(event('$reply', '$root'))).toBe(true);
    expect(isThreadReply(event('$root', '$root'))).toBe(false);
    expect(isThreadReply(event('$plain'))).toBe(false);
  });
});

describe('receiptThreadId', () => {
  const base = { serverSupportsThreadedReceipts: true, threadRepliesInTimeline: true };

  it('stays unthreaded on servers without threaded receipts', () => {
    expect(
      receiptThreadId({ ...base, serverSupportsThreadedReceipts: false, threadRootId: '$r' }),
    ).toBeUndefined();
    expect(
      receiptThreadId({
        ...base,
        serverSupportsThreadedReceipts: false,
        threadRepliesInTimeline: false,
      }),
    ).toBeUndefined();
  });

  it('scopes a thread view to its thread in both modes', () => {
    expect(receiptThreadId({ ...base, threadRootId: '$r' })).toBe('$r');
    expect(receiptThreadId({ ...base, threadRootId: '$r', threadRepliesInTimeline: false })).toBe(
      '$r',
    );
  });

  it('reads the main timeline unthreaded when replies are shown in it', () => {
    expect(receiptThreadId(base)).toBeUndefined();
  });

  it('reads only the main timeline when replies are hidden from it', () => {
    expect(receiptThreadId({ ...base, threadRepliesInTimeline: false })).toBe(MAIN_THREAD_ID);
  });
});

describe('threadActivityTs', () => {
  it('uses the latest reply when it is newer than the root', () => {
    expect(threadActivityTs(10, { latest_event: { origin_server_ts: 50 } })).toBe(50);
  });

  it('falls back to the root without a usable bundle', () => {
    expect(threadActivityTs(10, undefined)).toBe(10);
    expect(threadActivityTs(10, { latest_event: {} })).toBe(10);
    expect(threadActivityTs(10, { latest_event: { origin_server_ts: 5 } })).toBe(10);
  });
});

describe('mergeThreadItems', () => {
  it('orders newest activity first and drops duplicates', () => {
    const merged = mergeThreadItems(
      [
        { rootId: '$a', activityTs: 30 },
        { rootId: '$b', activityTs: 20 },
      ],
      [
        { rootId: '$c', activityTs: 25 },
        { rootId: '$b', activityTs: 10 },
      ],
    );
    expect(merged.map((i) => i.rootId)).toEqual(['$a', '$c', '$b']);
    expect(merged.find((i) => i.rootId === '$b')?.activityTs).toBe(20);
  });

  it('lets a newer sighting move a thread up', () => {
    const merged = mergeThreadItems(
      [
        { rootId: '$a', activityTs: 30 },
        { rootId: '$b', activityTs: 20 },
      ],
      [{ rootId: '$b', activityTs: 40 }],
    );
    expect(merged.map((i) => i.rootId)).toEqual(['$b', '$a']);
  });
});

describe('sumThreadUnreads', () => {
  it('adds totals and highlights', () => {
    expect(
      sumThreadUnreads([
        { total: 2, highlight: 0 },
        { total: 1, highlight: 1 },
      ]),
    ).toEqual({ total: 3, highlight: 1 });
    expect(sumThreadUnreads([])).toEqual({ total: 0, highlight: 0 });
  });
});

describe('threadRootPreview', () => {
  const root = (opts: {
    type?: string;
    content?: Record<string, unknown>;
    redacted?: boolean;
    failed?: boolean;
  }): MatrixEvent =>
    ({
      isRedacted: () => !!opts.redacted,
      isDecryptionFailure: () => !!opts.failed,
      getType: () => opts.type ?? 'm.room.message',
      getContent: () => opts.content ?? {},
    }) as unknown as MatrixEvent;

  it('shows text on one line', () => {
    expect(threadRootPreview(root({ content: { msgtype: 'm.text', body: 'a\n  b' } }))).toBe('a b');
  });

  it('labels media and placeholders', () => {
    expect(threadRootPreview(root({ content: { msgtype: 'm.image', body: 'x.png' } }))).toBe(
      'Image',
    );
    expect(threadRootPreview(root({ redacted: true }))).toBe('Message deleted');
    expect(threadRootPreview(root({ failed: true }))).toBe('Unable to decrypt message');
    expect(threadRootPreview(root({ type: 'm.room.encrypted' }))).toBe('Encrypted message');
    expect(threadRootPreview(root({ content: {} }))).toBe('Message');
  });

  it('bounds long bodies', () => {
    const preview = threadRootPreview(
      root({ content: { msgtype: 'm.text', body: 'x'.repeat(500) } }),
    );
    expect(preview.length).toBe(201);
  });
});

describe('unreadAfterThreadedReceipts', () => {
  const threads = new Map([
    ['$a', { total: 2, highlight: 1 }],
    ['$b', { total: 1, highlight: 0 }],
  ]);
  const main = { total: 4, highlight: 0 };

  it('keeps every thread after a main-timeline receipt', () => {
    expect(unreadAfterThreadedReceipts(main, threads, ['main'])).toEqual({
      total: 3,
      highlight: 1,
    });
  });

  it('keeps the main timeline and the other threads after a thread receipt', () => {
    expect(unreadAfterThreadedReceipts(main, threads, ['$a'])).toEqual({ total: 5, highlight: 0 });
  });

  it('reaches zero once everything is read', () => {
    expect(unreadAfterThreadedReceipts(main, threads, ['main', '$a', '$b'])).toEqual({
      total: 0,
      highlight: 0,
    });
  });
});
