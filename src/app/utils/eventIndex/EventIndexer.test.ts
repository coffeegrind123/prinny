import { EventEmitter } from 'events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ClientEvent,
  Direction,
  IEvent,
  MatrixClient,
  MatrixEvent,
  MatrixEventEvent,
  RoomEvent,
  SyncState,
} from 'matrix-js-sdk';
import { Checkpoint, IndexBackend, IndexEvent } from './api';
import { EventIndexer } from './EventIndexer';

/**
 * The indexer against an in-memory stand-in for the Rust store (same
 * semantics for what it is tested on: dedupe by id, tombstones, checkpoint
 * move in one step, `alreadyIndexed`) and a fake client that serves
 * `/messages` pages from a list.
 */

const ENC = '!enc:test';
const PLAIN = '!plain:test';

type Page = { chunk: Partial<IEvent>[]; end?: string };

class FakeBackend implements IndexBackend {
  events = new Map<string, IndexEvent>();

  tombstones = new Set<string>();

  checkpoints: Checkpoint[] = [];

  removed = false;

  open = vi.fn(async () => ({
    created: this.events.size === 0 && this.checkpoints.length === 0,
    retokenized: false,
    eventCount: this.events.size,
  }));

  close = vi.fn(async () => undefined);

  remove = vi.fn(async () => {
    this.removed = true;
    this.events.clear();
    this.checkpoints = [];
  });

  addEvents = vi.fn(
    async (events: IndexEvent[], checkpoint?: Checkpoint | null, old?: Checkpoint | null) => {
      let added = 0;
      events.forEach((e) => {
        if (this.tombstones.has(e.eventId) || this.events.has(e.eventId)) return;
        this.events.set(e.eventId, e);
        added += 1;
      });
      if (old) await this.removeCheckpoint(old);
      if (checkpoint) await this.addCheckpoint(checkpoint);
      return { added, alreadyIndexed: events.length > 0 && added === 0 };
    },
  );

  deleteEvents = vi.fn(async (ids: string[]) => {
    let n = 0;
    ids.forEach((id) => {
      this.tombstones.add(id);
      if (this.events.delete(id)) n += 1;
    });
    return n;
  });

  deleteRoom = vi.fn(async () => 0);

  search = vi.fn();

  loadCheckpoints = vi.fn(async () => [...this.checkpoints]);

  addCheckpoint = vi.fn(async (c: Checkpoint) => {
    this.checkpoints.push(c);
  });

  removeCheckpoint = vi.fn(async (c: Checkpoint) => {
    this.checkpoints = this.checkpoints.filter(
      (x) => !(x.roomId === c.roomId && x.token === c.token && x.direction === c.direction),
    );
  });

  indexedRooms = vi.fn(async () =>
    Array.from(new Set([...this.events.values()].map((e) => e.roomId))),
  );

  stats = vi.fn();
}

const msg = (id: string, body: string, extra: Partial<IEvent> = {}): Partial<IEvent> => ({
  event_id: id,
  type: 'm.room.message',
  sender: '@bob:test',
  origin_server_ts: 1,
  content: { msgtype: 'm.text', body },
  ...extra,
});

function fakeRoom(
  roomId: string,
  encrypted: boolean,
  token: string | null,
  liveEvents: MatrixEvent[] = [],
) {
  const timelineSet = {};
  return {
    roomId,
    hasEncryptionStateEvent: () => encrypted,
    getMyMembership: () => 'join',
    getLiveTimeline: () => ({
      getPaginationToken: () => token,
      getEvents: () => liveEvents,
    }),
    getUnfilteredTimelineSet: () => timelineSet,
    getMember: () => null,
  };
}

function fakeClient(rooms: ReturnType<typeof fakeRoom>[], pages: Record<string, Page | Error>) {
  const emitter = new EventEmitter();
  const requests: string[] = [];
  const client = Object.assign(emitter, {
    getSafeUserId: () => '@me:test',
    getDeviceId: () => 'DEVICE',
    getSyncState: () => SyncState.Syncing,
    getRooms: () => rooms,
    getRoom: (id: string) => rooms.find((r) => r.roomId === id) ?? null,
    createMessagesRequest: vi.fn(
      async (roomId: string, token: string, _limit: number, dir: Direction) => {
        const key = `${roomId}|${token}|${dir}`;
        requests.push(key);
        const page = pages[key];
        if (page instanceof Error) throw page;
        return { chunk: page?.chunk ?? [], start: token, end: page?.end, state: [] };
      },
    ),
    getEventMapper: () => (raw: Partial<IEvent>) => new MatrixEvent(raw),
    decryptEventIfNeeded: vi.fn(async () => undefined),
  });
  return {
    client: client as unknown as MatrixClient,
    requests,
    messages: client.createMessagesRequest,
    emit: (...args: [string, ...unknown[]]) => emitter.emit(...args),
  };
}

const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
};

const tick = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

const makeIndexer = (client: MatrixClient, backend: FakeBackend, storage = memoryStorage()) =>
  new EventIndexer(client, {
    backend,
    tokenizer: 'words',
    crawlDelay: () => 0,
    sleep: () => tick(),
    storage,
  });

const until = async (check: () => boolean, what: string) => {
  for (let i = 0; i < 500; i += 1) {
    if (check()) return;
    await tick();
  }
  throw new Error(`timed out waiting for ${what}`);
};

let running: EventIndexer | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

describe('EventIndexer', () => {
  it('crawls every encrypted room to its start, then reports it complete', async () => {
    const backend = new FakeBackend();
    const live = [new MatrixEvent({ ...msg('$3', 'third'), room_id: ENC })];
    const rooms = [fakeRoom(ENC, true, 't0', live), fakeRoom(PLAIN, false, 'p0')];
    const { client, requests } = fakeClient(rooms, {
      [`${ENC}|t0|b`]: { chunk: [msg('$2', 'second'), msg('$1', 'first')], end: 't1' },
      [`${ENC}|t1|b`]: { chunk: [], end: undefined },
    });

    running = makeIndexer(client, backend);
    await running.open();
    expect(running.coverage(ENC).complete).toBe(false);

    await until(
      () =>
        backend.events.size === 3 &&
        backend.checkpoints.length === 0 &&
        !running?.getStatus().crawlingRoomId,
      'crawl',
    );

    expect([...backend.events.keys()].sort()).toEqual(['$1', '$2', '$3']);
    expect(requests.some((r) => r.startsWith(PLAIN))).toBe(false);
    expect(running.coverage(ENC)).toEqual({ complete: true });
    expect(requests).toEqual([`${ENC}|t0|b`, `${ENC}|t1|b`]);
  });

  it('indexes what the live timeline already holds without fetching it again', async () => {
    // A client that has been running since the room began: its live timeline
    // holds all of the history, and its back-pagination token is the room's start.
    const backend = new FakeBackend();
    const live = [
      new MatrixEvent({ ...msg('$1', 'first'), room_id: ENC }),
      new MatrixEvent({ ...msg('$2', 'second'), room_id: ENC }),
    ];
    const { client, requests } = fakeClient([fakeRoom(ENC, true, 'start', live)], {
      [`${ENC}|start|b`]: { chunk: [] },
    });

    running = makeIndexer(client, backend);
    await running.open();
    await until(
      () => backend.events.size === 2 && backend.checkpoints.length === 0,
      'live timeline',
    );

    expect(requests.filter((r) => r.endsWith('|f'))).toEqual([]);
    expect(backend.addCheckpoint.mock.calls.map(([c]) => c.direction)).toEqual(['b']);
    expect(running.coverage(ENC)).toEqual({ complete: true });
  });

  it('counts any outstanding checkpoint as history the index lacks', async () => {
    const backend = new FakeBackend();
    backend.checkpoints = [{ roomId: ENC, token: 'fwd', direction: 'f', fullCrawl: false }];
    const storage = memoryStorage();
    storage.setItem('app.prinny.eventIndex.initialized:@me:test|DEVICE', 'true');
    const { client } = fakeClient([fakeRoom(ENC, true, 't0')], {});
    running = new EventIndexer(client, {
      backend,
      tokenizer: 'words',
      crawlDelay: () => 0,
      sleep: (_ms, signal) =>
        new Promise((resolve) => {
          signal.addEventListener('abort', () => resolve(), { once: true });
        }),
      storage,
    });
    await running.open();
    expect(running.coverage(ENC)).toEqual({ complete: false });
  });

  it('names where the unindexed history starts while a room is being crawled', async () => {
    const backend = new FakeBackend();
    backend.checkpoints = [{ roomId: ENC, token: 'deep', direction: 'b', fullCrawl: true }];
    backend.events.set('$x', { eventId: '$x', roomId: ENC } as IndexEvent);
    const storage = memoryStorage();
    storage.setItem('app.prinny.eventIndex.initialized:@me:test|DEVICE', 'true');
    const { client } = fakeClient([fakeRoom(ENC, true, 't0')], {
      [`${ENC}|deep|b`]: new Error('offline'),
    });

    running = new EventIndexer(client, {
      backend,
      tokenizer: 'words',
      crawlDelay: () => 0,
      // The crawler never gets past its first sleep in this test.
      sleep: (_ms, signal) =>
        new Promise((resolve) => {
          signal.addEventListener('abort', () => resolve(), { once: true });
        }),
      storage,
    });
    await running.open();
    expect(running.coverage(ENC)).toEqual({ complete: false, resumeToken: 'deep' });
    expect(running.coverage('!other:test')).toEqual({ complete: true });
  });

  it('adds the first-crawl checkpoints only once per account and device', async () => {
    const backend = new FakeBackend();
    const storage = memoryStorage();
    const { client } = fakeClient([fakeRoom(ENC, true, 't0')], {});

    const first = makeIndexer(client, backend, storage);
    await first.open();
    await until(() => backend.addCheckpoint.mock.calls.length >= 1, 'initial checkpoints');
    await first.close();

    backend.addCheckpoint.mockClear();
    running = makeIndexer(client, backend, storage);
    await running.open();
    await tick();
    expect(backend.addCheckpoint).not.toHaveBeenCalled();
  });

  it('drops a room it may not read and retries one that failed', async () => {
    const backend = new FakeBackend();
    const forbidden = Object.assign(new Error('forbidden'), { httpStatus: 403 });
    let failures = 0;
    const { client, messages } = fakeClient(
      [fakeRoom(ENC, true, 't0'), fakeRoom('!gone:test', true, 'g0')],
      {
        ['!gone:test|g0|b']: forbidden,
        ['!gone:test|g0|f']: forbidden,
        [`${ENC}|t0|f`]: { chunk: [] },
      },
    );
    const real = messages.getMockImplementation()!;
    messages.mockImplementation(
      async (roomId: string, token: string, limit: number, dir: Direction) => {
        if (roomId === ENC && dir === Direction.Backward && failures < 2) {
          failures += 1;
          throw new Error('network');
        }
        if (roomId === ENC && dir === Direction.Backward) {
          return { chunk: [], start: token, end: undefined, state: [] };
        }
        return real(roomId, token, limit, dir);
      },
    );

    running = makeIndexer(client, backend);
    await running.open();
    await until(() => backend.checkpoints.length === 0 && failures === 2, 'crawl to settle');
    expect(running.coverage('!gone:test').complete).toBe(true);
    expect(running.coverage(ENC).complete).toBe(true);
  });

  it('indexes live events in encrypted rooms only, and removes what is redacted', async () => {
    const backend = new FakeBackend();
    const enc = fakeRoom(ENC, true, null);
    const plain = fakeRoom(PLAIN, false, null);
    const { client, emit } = fakeClient([enc, plain], {});
    running = makeIndexer(client, backend);
    await running.open();

    const live = { liveEvent: true };
    emit(
      RoomEvent.Timeline,
      new MatrixEvent({ ...msg('$a', 'secret'), room_id: ENC }),
      enc,
      false,
      false,
      live,
    );
    emit(
      RoomEvent.Timeline,
      new MatrixEvent({ ...msg('$b', 'public'), room_id: PLAIN }),
      plain,
      false,
      false,
      live,
    );
    await tick();
    await running.flushLive();
    expect([...backend.events.keys()]).toEqual(['$a']);

    emit(
      RoomEvent.Timeline,
      new MatrixEvent({
        event_id: '$r',
        type: 'm.room.redaction',
        sender: '@bob:test',
        room_id: ENC,
        content: { redacts: '$a' },
      }),
      enc,
      false,
      false,
      live,
    );
    await running.flushLive();
    expect(backend.events.size).toBe(0);
    expect(backend.tombstones.has('$a')).toBe(true);
  });

  it('indexes an event whose keys arrive after it was received', async () => {
    const backend = new FakeBackend();
    const enc = fakeRoom(ENC, true, null);
    const { client, emit } = fakeClient([enc], {});
    running = makeIndexer(client, backend);
    await running.open();

    const late = new MatrixEvent({ ...msg('$late', 'finally readable'), room_id: ENC });
    emit(MatrixEventEvent.Decrypted, late, undefined);
    emit(
      MatrixEventEvent.Decrypted,
      new MatrixEvent({ ...msg('$p', 'plain'), room_id: PLAIN }),
      undefined,
    );
    await running.flushLive();
    expect([...backend.events.keys()]).toEqual(['$late']);
  });

  it('starts crawling a room that becomes encrypted', async () => {
    const backend = new FakeBackend();
    const storage = memoryStorage();
    storage.setItem('app.prinny.eventIndex.initialized:@me:test|DEVICE', 'true');
    const room = fakeRoom(ENC, true, 'n0');
    const { client, emit } = fakeClient([room], {
      [`${ENC}|n0|b`]: { chunk: [msg('$old', 'history')] },
    });
    running = makeIndexer(client, backend, storage);
    await running.open();

    emit(
      'RoomState.events',
      new MatrixEvent({ type: 'm.room.encryption', state_key: '', content: {} }),
      { roomId: ENC },
      null,
    );
    await until(() => backend.events.has('$old'), 'new room crawl');
  });

  it('deletes the index and forgets the first crawl on destroy', async () => {
    const backend = new FakeBackend();
    const storage = memoryStorage();
    const { client, emit } = fakeClient([], {});
    const indexer = makeIndexer(client, backend, storage);
    await indexer.open();
    emit(ClientEvent.Sync, SyncState.Syncing);
    await until(
      () => storage.getItem('app.prinny.eventIndex.initialized:@me:test|DEVICE') === 'true',
      'init',
    );

    await indexer.destroy();
    expect(backend.remove).toHaveBeenCalledWith('@me:test', 'DEVICE');
    expect(storage.getItem('app.prinny.eventIndex.initialized:@me:test|DEVICE')).toBeNull();
    expect(indexer.getStatus().state).toBe('closed');
  });

  it('reports a failure to open, and does not listen', async () => {
    const backend = new FakeBackend();
    backend.open.mockRejectedValueOnce({ code: 'keyringUnavailable', message: 'no keyring' });
    const { client } = fakeClient([], {});
    const indexer = makeIndexer(client, backend);
    await expect(indexer.open()).rejects.toMatchObject({ code: 'keyringUnavailable' });
    expect(indexer.getStatus()).toMatchObject({
      state: 'error',
      error: { code: 'keyringUnavailable' },
    });
    expect((client as unknown as EventEmitter).listenerCount(RoomEvent.Timeline)).toBe(0);
  });
});
