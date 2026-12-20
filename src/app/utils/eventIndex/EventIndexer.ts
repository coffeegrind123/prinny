import {
  ClientEvent,
  Direction,
  EventTimelineSet,
  EventType,
  IRoomTimelineData,
  MatrixClient,
  MatrixEvent,
  MatrixEventEvent,
  Room,
  RoomEvent,
  RoomState,
  RoomStateEvent,
  SyncState,
} from 'matrix-js-sdk';
import {
  Checkpoint,
  IndexBackend,
  IndexError,
  IndexEvent,
  IndexOpenInfo,
  IndexTokenizer,
  isIndexError,
} from './api';
import { IndexProfile, redactedEventId, toIndexEvent } from './indexEvents';

/**
 * Keeps the desktop search index (`src-tauri/src/event_index/`) in step with
 * the account's encrypted rooms. Re-derived from Element's `EventIndex.ts`
 * (v1.12.36), on our tree:
 *
 * - **Crawler.** Each encrypted room gets checkpoints (a `/messages` token plus
 *   a direction). The crawler takes one, fetches 100 events, decrypts and
 *   stores them, and in the same database transaction replaces the checkpoint
 *   with the next token, so a crash never skips or repeats history. Rooms are
 *   served round-robin, one request every `crawlDelay` ms. A room's first crawl
 *   indexes what the live timeline already holds and goes back from there to
 *   the room's start (`fullCrawl`); later gaps (a limited sync) stop at the
 *   first page that is already indexed.
 * - **Live events.** New events in encrypted rooms are indexed as they arrive,
 *   in batches. Redactions remove what they redact; edits are their own rows.
 * - **Late keys.** An event that could not be decrypted when crawled or
 *   received is indexed once its keys arrive (key backup, a forwarded key).
 *   Element's indexer leaves those out for good.
 *
 * Differences from Element on purpose: no forward checkpoint (see
 * `addRoomCheckpoint`); the "rooms already crawled once" mark is
 * kept per account and device in localStorage, not inferred from an empty
 * index (an account whose encrypted rooms hold no text would otherwise re-crawl
 * everything at every start); and the room v11 `content.redacts` is honoured.
 */

const EVENTS_PER_CRAWL = 100;
/** A user-set delay below this is raised to it, as Element does. */
export const MIN_CRAWL_DELAY_MS = 100;
/** How long the crawler sleeps when it has nothing to do. */
const IDLE_DELAY_MS = 5000;
/** Live events are written at most this often, or when this many are waiting. */
const LIVE_FLUSH_MS = 1000;
const LIVE_FLUSH_COUNT = 100;
/** `/messages` answers this when we may not read the room's history. */
const HTTP_FORBIDDEN = 403;

const INITIALIZED_KEY_PREFIX = 'app.prinny.eventIndex.initialized:';

export type IndexerState = 'closed' | 'opening' | 'ready' | 'error';

export type IndexerStatus = {
  state: IndexerState;
  error?: IndexError;
  /** The room the crawler is fetching from right now. */
  crawlingRoomId?: string;
  /** Rooms with history still to fetch, the current one included. */
  pendingRoomIds: string[];
  /** Bumped whenever the index content changes, so views can refetch. */
  revision: number;
};

/** How much of a room's history the index holds. */
export type RoomCoverage = {
  /** The index holds the room's whole history (as far as the server lets us read). */
  complete: boolean;
  /**
   * Where the history the index lacks begins, going backwards: the token of
   * the room's oldest outstanding backward checkpoint. A search can read on
   * from here itself instead of waiting for the crawler.
   */
  resumeToken?: string;
};

export type IndexerOptions = {
  backend: IndexBackend;
  tokenizer: IndexTokenizer;
  /** Milliseconds between crawler requests, read before each one. */
  crawlDelay: () => number;
  /** Swappable for tests. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
};

const abortableSleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener('abort', onAbort, { once: true });
  });

const httpStatus = (e: unknown): number | undefined => {
  const status = (e as { httpStatus?: unknown })?.httpStatus;
  return typeof status === 'number' ? status : undefined;
};

const sameCheckpoint = (a: Checkpoint, b: Checkpoint) =>
  a.roomId === b.roomId && a.token === b.token && a.direction === b.direction;

const toIndexError = (e: unknown): IndexError =>
  isIndexError(e) ? e : { code: 'io', message: e instanceof Error ? e.message : String(e) };

export class EventIndexer {
  private readonly mx: MatrixClient;

  private readonly opts: Required<Omit<IndexerOptions, 'storage'>> & {
    storage?: IndexerOptions['storage'];
  };

  private checkpoints: Checkpoint[] = [];

  private current: Checkpoint | null = null;

  private needsInitialCheckpoints = false;

  /** Rooms whose first crawl is being set up: not covered, though no checkpoint shows it yet. */
  private readonly preparing = new Set<string>();

  /** The first crawl of every room, while it is being set up (one at a time). */
  private initializing: Promise<void> | null = null;

  /** Rooms with at least one indexed event, or a checkpoint of their own. */
  private readonly knownRooms = new Set<string>();

  private crawlAbort: AbortController | null = null;

  private crawler: Promise<void> | null = null;

  private liveQueue: IndexEvent[] = [];

  private liveTimer: ReturnType<typeof setTimeout> | null = null;

  private liveWrite: Promise<void> = Promise.resolve();

  private listening = false;

  private status: IndexerStatus = { state: 'closed', pendingRoomIds: [], revision: 0 };

  private readonly subscribers = new Set<(status: IndexerStatus) => void>();

  private userId = '';

  private deviceId = '';

  constructor(mx: MatrixClient, options: IndexerOptions) {
    this.mx = mx;
    this.opts = {
      sleep: abortableSleep,
      ...options,
    };
  }

  // ── status ──────────────────────────────────────────────────────────

  getStatus(): IndexerStatus {
    return this.status;
  }

  subscribe(fn: (status: IndexerStatus) => void): () => void {
    this.subscribers.add(fn);
    return () => {
      this.subscribers.delete(fn);
    };
  }

  private setStatus(patch: Partial<IndexerStatus>) {
    this.status = { ...this.status, ...patch };
    this.subscribers.forEach((fn) => fn(this.status));
  }

  private publishQueue() {
    const pending = new Set(this.checkpoints.map((c) => c.roomId));
    if (this.current) pending.add(this.current.roomId);
    this.setStatus({
      crawlingRoomId: this.current?.roomId,
      pendingRoomIds: Array.from(pending),
    });
  }

  private bumpRevision() {
    this.setStatus({ revision: this.status.revision + 1 });
  }

  get backend(): IndexBackend {
    return this.opts.backend;
  }

  isReady(): boolean {
    return this.status.state === 'ready';
  }

  /** How much of `roomId`'s history the index holds right now. */
  coverage(roomId: string): RoomCoverage {
    if (!this.isReady() || this.needsInitialCheckpoints) return { complete: false };

    if (this.preparing.has(roomId)) return { complete: false };
    const pending = this.pendingCheckpoints().filter((c) => c.roomId === roomId);
    if (pending.length === 0) return { complete: true };

    // A room's first crawl (fullCrawl) is where its unindexed history starts;
    // a gap checkpoint only stands for a hole above already-indexed history.
    // A forward checkpoint (written by no current code, but an index may hold
    // one) names no place to read back from.
    const backward = pending.filter((c) => c.direction === Direction.Backward);
    const resume = backward.find((c) => c.fullCrawl) ?? backward[0];
    return resume ? { complete: false, resumeToken: resume.token } : { complete: false };
  }

  // ── lifecycle ───────────────────────────────────────────────────────

  private initializedKey() {
    return `${INITIALIZED_KEY_PREFIX}${this.userId}|${this.deviceId}`;
  }

  async open(): Promise<IndexOpenInfo> {
    const userId = this.mx.getSafeUserId();
    const deviceId = this.mx.getDeviceId();
    if (!deviceId) {
      const error: IndexError = { code: 'invalid', message: 'this session has no device id' };
      this.setStatus({ state: 'error', error });
      throw error;
    }
    this.userId = userId;
    this.deviceId = deviceId;

    this.setStatus({ state: 'opening', error: undefined });

    let info: IndexOpenInfo;
    try {
      info = await this.backend.open(userId, deviceId, this.opts.tokenizer);
      this.checkpoints = await this.backend.loadCheckpoints();
      (await this.backend.indexedRooms()).forEach((roomId) => this.knownRooms.add(roomId));
    } catch (e) {
      const error = toIndexError(e);
      this.setStatus({ state: 'error', error });
      throw error;
    }
    this.checkpoints.forEach((c) => this.knownRooms.add(c.roomId));

    const storage = this.opts.storage;
    if (info.created) storage?.removeItem(this.initializedKey());
    this.needsInitialCheckpoints = storage?.getItem(this.initializedKey()) !== 'true';

    this.listen();
    this.setStatus({ state: 'ready', error: undefined });
    this.publishQueue();

    // Turned on mid-session: the next sync may be a long poll away.
    if (this.mx.getSyncState() === SyncState.Syncing) {
      this.onSync(SyncState.Syncing);
    }

    return info;
  }

  /** Stops crawling, writes what is queued and closes the database. */
  async close(): Promise<void> {
    this.unlisten();
    await this.stopCrawler();
    await this.flushLive();
    if (this.status.state === 'ready') {
      try {
        await this.backend.close();
      } catch {
        // Closing twice, or the shell is going away: nothing to keep.
      }
    }
    this.setStatus({ state: 'closed', crawlingRoomId: undefined, pendingRoomIds: [] });
  }

  /**
   * Switches the tokenizer. The shell rebuilds the full-text index from the
   * events it holds, so nothing is fetched again.
   */
  async setTokenizer(tokenizer: IndexTokenizer): Promise<void> {
    if (tokenizer === this.opts.tokenizer) return;
    this.opts.tokenizer = tokenizer;
    if (!this.isReady()) return;
    await this.backend.open(this.userId, this.deviceId, tokenizer);
    this.bumpRevision();
  }

  /** Closes and deletes the index of this account and device, and its key. */
  async destroy(): Promise<void> {
    await this.close();
    this.liveQueue = [];
    this.opts.storage?.removeItem(this.initializedKey());
    if (this.userId && this.deviceId) {
      await this.backend.remove(this.userId, this.deviceId);
    }
  }

  // ── listeners ───────────────────────────────────────────────────────

  private listen() {
    if (this.listening) return;
    this.listening = true;
    this.mx.on(ClientEvent.Sync, this.onSync);
    this.mx.on(RoomEvent.Timeline, this.onTimeline);
    this.mx.on(RoomEvent.TimelineReset, this.onTimelineReset);
    this.mx.on(RoomStateEvent.Events, this.onStateEvent);
    this.mx.on(MatrixEventEvent.Decrypted, this.onDecrypted);
  }

  private unlisten() {
    if (!this.listening) return;
    this.listening = false;
    this.mx.removeListener(ClientEvent.Sync, this.onSync);
    this.mx.removeListener(RoomEvent.Timeline, this.onTimeline);
    this.mx.removeListener(RoomEvent.TimelineReset, this.onTimelineReset);
    this.mx.removeListener(RoomStateEvent.Events, this.onStateEvent);
    this.mx.removeListener(MatrixEventEvent.Decrypted, this.onDecrypted);
  }

  private isEncryptedRoom(roomId: string | undefined): boolean {
    if (!roomId) return false;
    return !!this.mx.getRoom(roomId)?.hasEncryptionStateEvent();
  }

  private onSync = (state: SyncState) => {
    if (state !== SyncState.Syncing || !this.isReady()) return;

    (async () => {
      if (this.needsInitialCheckpoints) await this.addInitialCheckpoints();
      this.startCrawler();
      await this.flushLive();
    })().catch((e) => {
      console.warn('[event-index] sync step failed', e);
    });
  };

  private onTimeline = (
    mEvent: MatrixEvent,
    room: Room | undefined,
    toStartOfTimeline: boolean | undefined,
    removed: boolean,
    data: IRoomTimelineData,
  ) => {
    // A notification timeline has no room; the same event comes again with one.
    if (!room || removed || !this.isReady()) return;
    if (!room.hasEncryptionStateEvent()) return;

    const redacted = redactedEventId(mEvent);
    if (redacted) {
      this.deleteEvents([redacted]);
      return;
    }

    if (toStartOfTimeline || !data?.liveEvent) return;

    this.mx
      .decryptEventIfNeeded(mEvent)
      .catch(() => undefined)
      .then(() => this.queueLive(mEvent, room.roomId, this.liveProfile(mEvent)));
  };

  /**
   * An event decrypted after the fact: its keys arrived late. Anything that
   * passes the filter is offered again; the index ignores what it already has.
   */
  private onDecrypted = (mEvent: MatrixEvent, err?: Error) => {
    if (err || !this.isReady() || mEvent.isDecryptionFailure()) return;
    const roomId = mEvent.getRoomId();
    if (!this.isEncryptedRoom(roomId)) return;
    this.queueLive(mEvent, roomId as string, this.liveProfile(mEvent));
  };

  private onTimelineReset = (room: Room | undefined, timelineSet: EventTimelineSet) => {
    if (!room || !this.isReady() || !room.hasEncryptionStateEvent()) return;
    // Only the room's main timeline: thread and notification sets reset on
    // their own schedule and say nothing about a gap in the room.
    if (timelineSet !== room.getUnfilteredTimelineSet()) return;
    this.addRoomCheckpoint(room, false).catch(() => undefined);
  };

  private onStateEvent = (mEvent: MatrixEvent, state: RoomState) => {
    if (!this.isReady() || mEvent.getType() !== EventType.RoomEncryption) return;
    if (this.knownRooms.has(state.roomId)) return;
    const room = this.mx.getRoom(state.roomId);
    if (!room) return;
    // Newly joined, or encryption just turned on: crawl its whole history.
    this.addRoomCheckpoint(room, true).catch(() => undefined);
  };

  private liveProfile(mEvent: MatrixEvent): IndexProfile {
    return {
      displayname: mEvent.sender?.rawDisplayName,
      avatarUrl: mEvent.sender?.getMxcAvatarUrl() ?? undefined,
    };
  }

  // ── writing ─────────────────────────────────────────────────────────

  private queueLive(mEvent: MatrixEvent, roomId: string, profile: IndexProfile) {
    const entry = toIndexEvent(mEvent, roomId, profile);
    if (!entry) {
      if (mEvent.isDecryptionFailure() && !mEvent.isRedacted()) this.awaitKeys(mEvent, roomId);
      return;
    }

    this.liveQueue.push(entry);
    if (this.liveQueue.length >= LIVE_FLUSH_COUNT) {
      this.flushLive().catch(() => undefined);
      return;
    }
    if (!this.liveTimer) {
      this.liveTimer = setTimeout(() => {
        this.liveTimer = null;
        this.flushLive().catch(() => undefined);
      }, LIVE_FLUSH_MS);
    }
  }

  /**
   * A crawled event could not be decrypted. The crawler's events are not
   * re-emitted on the client, so `onDecrypted` never hears of them; listen on
   * the event itself, which the crypto layer retries when its key arrives.
   */
  private awaitKeys(mEvent: MatrixEvent, roomId: string, profile?: IndexProfile) {
    mEvent.once(MatrixEventEvent.Decrypted, (decrypted, err) => {
      if (err || !this.isReady() || decrypted.isDecryptionFailure()) return;
      this.queueLive(decrypted, roomId, profile ?? this.liveProfile(decrypted));
    });
  }

  /** Writes queued live events. Writes are chained so they land in order. */
  flushLive(): Promise<void> {
    if (this.liveTimer) {
      clearTimeout(this.liveTimer);
      this.liveTimer = null;
    }
    const batch = this.liveQueue;
    this.liveQueue = [];
    if (batch.length === 0 || !this.isReady()) return this.liveWrite;

    this.liveWrite = this.liveWrite.then(async () => {
      try {
        const result = await this.backend.addEvents(batch);
        batch.forEach((e) => this.knownRooms.add(e.roomId));
        if (result.added > 0) this.bumpRevision();
      } catch (e) {
        console.warn('[event-index] could not store live events', e);
      }
    });
    return this.liveWrite;
  }

  private deleteEvents(eventIds: string[]) {
    // Ordered behind pending live writes, so a redaction never lands before
    // the event it removes (the tombstone would catch it, but in order is
    // cheaper than a tombstone race).
    this.liveWrite = this.liveWrite.then(async () => {
      try {
        const removed = await this.backend.deleteEvents(eventIds);
        if (removed > 0) this.bumpRevision();
      } catch (e) {
        console.warn('[event-index] could not remove redacted events', e);
      }
    });
  }

  // ── checkpoints ─────────────────────────────────────────────────────

  private storeCheckpoint(checkpoint: Checkpoint) {
    this.knownRooms.add(checkpoint.roomId);
    this.checkpoints.push(checkpoint);
    this.publishQueue();
    return this.backend.addCheckpoint(checkpoint);
  }

  /**
   * Indexes what `room`'s live timeline holds (already in memory, decrypted
   * here if needed) and starts a crawl backwards from its start. With no
   * token the live timeline is the room's whole history.
   *
   * Element instead also adds a forward checkpoint from the same token, which
   * downloads the live timeline's events again, and leaves them out of the
   * index until the crawler gets to them; a search in the meantime had no
   * place to read them from (the backward token of a client that has been
   * running since the room began is the room's start).
   */
  async addRoomCheckpoint(room: Room, fullCrawl: boolean): Promise<void> {
    const timeline = room.getLiveTimeline();
    const token = timeline.getPaginationToken(Direction.Backward);
    this.preparing.add(room.roomId);

    await Promise.all(
      timeline.getEvents().map(async (mEvent) => {
        await this.mx.decryptEventIfNeeded(mEvent).catch(() => undefined);
        this.queueLive(mEvent, room.roomId, this.liveProfile(mEvent));
      }),
    );
    this.knownRooms.add(room.roomId);

    try {
      if (token) {
        await this.storeCheckpoint({
          roomId: room.roomId,
          token,
          direction: Direction.Backward,
          fullCrawl,
        });
      }
    } catch (e) {
      console.warn(`[event-index] could not add a checkpoint for ${room.roomId}`, e);
    } finally {
      this.preparing.delete(room.roomId);
    }
  }

  /** The first crawl of every encrypted room the user is in. */
  addInitialCheckpoints(): Promise<void> {
    if (!this.initializing) {
      this.initializing = (async () => {
        const rooms = this.mx
          .getRooms()
          .filter((room) => room.getMyMembership() === 'join' && room.hasEncryptionStateEvent());

        await Promise.all(rooms.map((room) => this.addRoomCheckpoint(room, true)));

        // Only now: until every room has its checkpoint, coverage() must not
        // read "no checkpoint" as "fully indexed".
        this.needsInitialCheckpoints = false;
        this.opts.storage?.setItem(this.initializedKey(), 'true');
        this.publishQueue();
      })().finally(() => {
        this.initializing = null;
      });
    }
    return this.initializing;
  }

  // ── crawler ─────────────────────────────────────────────────────────

  startCrawler() {
    if (this.crawler || !this.isReady()) return;
    const abort = new AbortController();
    this.crawlAbort = abort;
    this.crawler = this.crawl(abort.signal)
      .catch((e) => console.warn('[event-index] crawler stopped', e))
      .finally(() => {
        this.crawler = null;
        this.current = null;
        this.publishQueue();
      });
  }

  async stopCrawler(): Promise<void> {
    this.crawlAbort?.abort();
    this.crawlAbort = null;
    await this.crawler;
  }

  private setCurrent(checkpoint: Checkpoint | null) {
    this.current = checkpoint;
    this.publishQueue();
  }

  private profilesFrom(state: MatrixEvent[], room: Room | null) {
    const profiles = new Map<string, IndexProfile>();
    state.forEach((mEvent) => {
      if (mEvent.getType() !== EventType.RoomMember) return;
      const content = mEvent.getContent<{
        membership?: string;
        displayname?: string;
        avatar_url?: string;
      }>();
      const userId = mEvent.getStateKey();
      if (!userId || content.membership !== 'join') return;
      profiles.set(userId, {
        displayname: typeof content.displayname === 'string' ? content.displayname : undefined,
        avatarUrl: typeof content.avatar_url === 'string' ? content.avatar_url : undefined,
      });
    });
    return (userId: string): IndexProfile => {
      const fromState = profiles.get(userId);
      if (fromState) return fromState;
      const member = room?.getMember(userId);
      return {
        displayname: member?.rawDisplayName,
        avatarUrl: member?.getMxcAvatarUrl() ?? undefined,
      };
    };
  }

  /** One crawler step: one `/messages` page for `checkpoint`. */
  private async crawlOnce(checkpoint: Checkpoint, signal: AbortSignal): Promise<void> {
    let res: Awaited<ReturnType<MatrixClient['createMessagesRequest']>>;
    try {
      res = await this.mx.createMessagesRequest(
        checkpoint.roomId,
        checkpoint.token,
        EVENTS_PER_CRAWL,
        checkpoint.direction as Direction,
      );
    } catch (e) {
      if (httpStatus(e) === HTTP_FORBIDDEN) {
        // Not allowed to read this far back (history visibility): done here.
        await this.backend.removeCheckpoint(checkpoint).catch(() => undefined);
        return;
      }
      console.warn(`[event-index] crawl of ${checkpoint.roomId} failed, retrying later`, e);
      this.checkpoints.push(checkpoint);
      return;
    }

    if (signal.aborted) {
      this.checkpoints.unshift(checkpoint);
      return;
    }

    if (res.chunk.length === 0) {
      await this.backend.removeCheckpoint(checkpoint).catch(() => undefined);
      return;
    }

    const mapper = this.mx.getEventMapper({ preventReEmit: true, decrypt: true });
    const events = res.chunk.map(mapper);
    const room = this.mx.getRoom(checkpoint.roomId);
    const profileOf = this.profilesFrom((res.state ?? []).map(mapper), room);

    await Promise.all(
      events
        .filter((mEvent) => mEvent.isEncrypted())
        .map((mEvent) =>
          this.mx.decryptEventIfNeeded(mEvent, { emit: false }).catch(() => undefined),
        ),
    );

    const redactions = events.map(redactedEventId).filter((id): id is string => !!id);
    const entries: IndexEvent[] = [];
    events.forEach((mEvent) => {
      const sender = mEvent.getSender() ?? '';
      const entry = toIndexEvent(mEvent, checkpoint.roomId, profileOf(sender));
      if (entry) {
        entries.push(entry);
        return;
      }
      if (mEvent.isDecryptionFailure() && !mEvent.isRedacted()) {
        this.awaitKeys(mEvent, checkpoint.roomId, profileOf(sender));
      }
    });

    const next: Checkpoint | null = res.end ? { ...checkpoint, token: res.end } : null;

    try {
      if (redactions.length > 0) await this.backend.deleteEvents(redactions);
      const result = await this.backend.addEvents(entries, next, checkpoint);
      if (entries.length > 0) this.knownRooms.add(checkpoint.roomId);
      if (result.added > 0 || redactions.length > 0) this.bumpRevision();

      // No token back: the server has nothing further that way.
      if (!next) return;

      // Caught up with what an earlier crawl stored: a gap is closed.
      if (result.alreadyIndexed && !next.fullCrawl) {
        await this.backend.removeCheckpoint(next);
        return;
      }

      this.checkpoints.push(next);
    } catch (e) {
      console.warn(`[event-index] could not store a crawl of ${checkpoint.roomId}`, e);
      this.checkpoints.push(checkpoint);
    }
  }

  private async crawl(signal: AbortSignal): Promise<void> {
    let idle = false;

    while (!signal.aborted) {
      const delay = idle ? IDLE_DELAY_MS : Math.max(MIN_CRAWL_DELAY_MS, this.opts.crawlDelay());
      if (this.current) this.setCurrent(null);

      await this.opts.sleep(delay, signal);
      if (signal.aborted) break;

      const checkpoint = this.checkpoints.shift();
      if (!checkpoint) {
        idle = true;
        continue;
      }
      idle = false;
      this.setCurrent(checkpoint);

      await this.crawlOnce(checkpoint, signal);
    }
  }

  /** For the settings page: checkpoints still queued, the one in flight included. */
  pendingCheckpoints(): Checkpoint[] {
    return [...(this.current ? [this.current] : []), ...this.checkpoints];
  }

  /** Whether the crawler still holds `checkpoint` (tests and diagnostics). */
  hasCheckpoint(checkpoint: Checkpoint): boolean {
    return this.pendingCheckpoints().some((c) => sameCheckpoint(c, checkpoint));
  }
}
