import { describe, expect, it, vi } from 'vitest';
import { IEvent, MatrixClient } from 'matrix-js-sdk';
import { isRedactable, redactEvents, scanRedactableEvents } from './bulkRedact';

const ev = (id: string, extra: Partial<IEvent> = {}): IEvent =>
  ({
    event_id: id,
    type: 'm.room.message',
    sender: '@spam:hs',
    origin_server_ts: 1000,
    content: {},
    unsigned: {},
    ...extra,
  }) as IEvent;

describe('isRedactable', () => {
  const filter = { senders: ['@spam:hs'] };

  it('takes a message from a listed sender', () => {
    expect(isRedactable(ev('a'), filter)).toBe(true);
  });

  it('skips other senders and already redacted events', () => {
    expect(isRedactable(ev('a', { sender: '@ok:hs' }), filter)).toBe(false);
    expect(
      isRedactable(ev('a', { unsigned: { redacted_because: {} } } as Partial<IEvent>), filter),
    ).toBe(false);
  });

  it('never touches the create, ACL, encryption or redaction events', () => {
    ['m.room.create', 'm.room.server_acl', 'm.room.encryption', 'm.room.redaction'].forEach(
      (type) => expect(isRedactable(ev('a', { type, state_key: '' }), filter)).toBe(false),
    );
  });

  it('keeps state events when asked to', () => {
    const member = ev('a', { type: 'm.room.member', state_key: '@spam:hs' });
    expect(isRedactable(member, filter)).toBe(true);
    expect(isRedactable(member, { ...filter, keepState: true })).toBe(false);
  });

  it('limits to the given types', () => {
    const types = ['m.reaction'];
    expect(isRedactable(ev('a'), { ...filter, types })).toBe(false);
    expect(isRedactable(ev('a', { type: 'm.reaction' }), { ...filter, types })).toBe(true);
  });
});

type Page = { chunk: IEvent[]; end?: string };

const fakeClient = (pages: Record<string, Page>, timestampError?: unknown) => {
  const requests: Record<string, string>[] = [];
  const mx = {
    timestampToEvent: vi.fn(async () => {
      if (timestampError) {
        throw timestampError;
      }
      return { event_id: '$start', origin_server_ts: 1000 };
    }),
    http: {
      authedRequest: vi.fn(async (_method: string, path: string, query: Record<string, string>) => {
        if (path.includes('/context/')) {
          return { start: 't0' };
        }
        requests.push(query);
        return pages[query.from] ?? { chunk: [] };
      }),
    },
  } as unknown as MatrixClient;
  return { mx, requests };
};

describe('scanRedactableEvents', () => {
  it('walks forwards to the live end and keeps matching events in order', async () => {
    const { mx, requests } = fakeClient({
      t0: { chunk: [ev('1'), ev('2', { sender: '@ok:hs' })], end: 't1' },
      t1: { chunk: [ev('3'), ev('1')], end: 't2' },
      t2: { chunk: [] },
    });
    const progress = vi.fn();

    const events = await scanRedactableEvents(
      mx,
      '!r:hs',
      { senders: ['@spam:hs'] },
      { since: 500, onProgress: progress },
    );

    expect(events.map((e) => e.event_id)).toEqual(['1', '3']);
    expect(requests.map((q) => q.from)).toEqual(['t0', 't1', 't2']);
    expect(JSON.parse(requests[0].filter)).toMatchObject({ senders: ['@spam:hs'] });
    expect(progress).toHaveBeenLastCalledWith({ scanned: 3, matched: 2 });
  });

  it('drops events older than since', async () => {
    const { mx } = fakeClient({ t0: { chunk: [ev('old', { origin_server_ts: 10 }), ev('new')] } });
    const events = await scanRedactableEvents(
      mx,
      '!r:hs',
      { senders: ['@spam:hs'] },
      { since: 500 },
    );
    expect(events.map((e) => e.event_id)).toEqual(['new']);
  });

  it('finds nothing when no event is that recent', async () => {
    const { mx } = fakeClient({}, { errcode: 'M_NOT_FOUND', httpStatus: 404 });
    await expect(
      scanRedactableEvents(mx, '!r:hs', { senders: ['@spam:hs'] }, { since: 500 }),
    ).resolves.toEqual([]);
  });

  it('passes other errors on', async () => {
    const { mx } = fakeClient({}, { errcode: 'M_FORBIDDEN', httpStatus: 403 });
    await expect(
      scanRedactableEvents(mx, '!r:hs', { senders: ['@spam:hs'] }, { since: 500 }),
    ).rejects.toMatchObject({ errcode: 'M_FORBIDDEN' });
  });

  it('stops when aborted', async () => {
    const { mx } = fakeClient({ t0: { chunk: [ev('1')], end: 't1' } });
    const controller = new AbortController();
    controller.abort();
    await expect(
      scanRedactableEvents(
        mx,
        '!r:hs',
        { senders: ['@spam:hs'] },
        { since: 0, signal: controller.signal },
      ),
    ).rejects.toThrow();
  });

  it('leaves the sender filter out for long sender lists', async () => {
    const senders = Array.from({ length: 51 }, (_, i) => `@u${i}:hs`);
    const { mx, requests } = fakeClient({ t0: { chunk: [] } });
    await scanRedactableEvents(mx, '!r:hs', { senders }, { since: 0 });
    expect(JSON.parse(requests[0].filter).senders).toBeUndefined();
  });
});

describe('redactEvents', () => {
  it('redacts each event with the reason and reports failures', async () => {
    const redactEvent = vi.fn(async (_room: string, id: string) => {
      if (id === 'bad') {
        throw Object.assign(new Error('nope'), { httpStatus: 403 });
      }
      return {};
    });
    const mx = { redactEvent } as unknown as MatrixClient;
    const progress = vi.fn();

    const failures = await redactEvents(mx, '!r:hs', ['a', 'bad', 'b'], 'spam', progress);

    expect(redactEvent).toHaveBeenCalledWith('!r:hs', 'a', undefined, { reason: 'spam' });
    expect(failures.map((f) => f.item)).toEqual(['bad']);
    expect(progress).toHaveBeenLastCalledWith({ done: 3, total: 3, failed: 1 });
  });

  it('sends no reason when none is given', async () => {
    const redactEvent = vi.fn(async () => ({}));
    await redactEvents({ redactEvent } as unknown as MatrixClient, '!r:hs', ['a']);
    expect(redactEvent).toHaveBeenCalledWith('!r:hs', 'a', undefined, undefined);
  });
});
