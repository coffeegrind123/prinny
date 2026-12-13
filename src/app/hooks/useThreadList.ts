import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Direction,
  EventTimelineSetHandlerMap,
  MatrixEvent,
  Room,
  RoomEvent,
} from 'matrix-js-sdk';
import { FeatureSupport, THREAD_RELATION_TYPE, Thread, ThreadFilterType } from 'matrix-js-sdk/lib/models/thread';
import { useMatrixClient } from './useMatrixClient';
import {
  ThreadBundle,
  ThreadListItem,
  isThreadReply,
  mergeThreadItems,
  threadActivityTs,
} from '../utils/threads';

export enum ThreadListFilter {
  All = 'all',
  Mine = 'mine',
}

export type ThreadListEntry = ThreadListItem & {
  root: MatrixEvent;
  /**
   * Reply count and latest reply. Kept apart from `root` because the root shown
   * is the room's own copy when it has one (current edits), and that copy's
   * bundle is as old as the sync that brought it.
   */
  bundle?: ThreadBundle;
};

export type ThreadList = {
  threads: ThreadListEntry[];
  loading: boolean;
  /** The server has no thread list endpoint (spec v1.4 / MSC3856). */
  unsupported: boolean;
  error?: string;
  canPaginate: boolean;
  paginate: () => void;
};

const PAGE_SIZE = 30;

const entryFor = (root: MatrixEvent, fresh: MatrixEvent): ThreadListEntry | undefined => {
  const rootId = root.getId();
  if (!rootId) return undefined;
  const bundle = fresh.getServerAggregatedRelation<ThreadBundle>(THREAD_RELATION_TYPE.name);
  return { rootId, root, bundle, activityTs: threadActivityTs(root.getTs(), bundle) };
};

/**
 * A room's threads, newest activity first, from `GET /rooms/{roomId}/threads`.
 *
 * Read directly rather than through `Room.fetchRoomThreads`, which needs the
 * sdk's `threadSupport` mode (see utils/threads.ts for why that stays off).
 * Live replies move their thread to the top, and a reply to a message that
 * was not a thread yet adds it, so the list stays current while open.
 */
export const useThreadList = (room: Room, filter: ThreadListFilter): ThreadList => {
  const mx = useMatrixClient();
  const unsupported = Thread.hasServerSideListSupport === FeatureSupport.None;

  const [threads, setThreads] = useState<ThreadListEntry[]>([]);
  const [nextBatch, setNextBatch] = useState<string | null | undefined>(undefined);
  const [loading, setLoading] = useState(!unsupported);
  const [error, setError] = useState<string>();

  // Pages for a filter the user has already left must not land in the new one.
  const generation = useRef(0);

  const loadPage = useCallback(
    async (from: string | null) => {
      if (unsupported) return;
      const current = generation.current;
      setLoading(true);
      setError(undefined);
      try {
        const res = await mx.createThreadListMessagesRequest(
          room.roomId,
          from,
          PAGE_SIZE,
          Direction.Backward,
          filter === ThreadListFilter.Mine ? ThreadFilterType.My : ThreadFilterType.All,
        );
        const mapper = mx.getEventMapper();
        const entries = (res.chunk ?? [])
          .map((raw) => {
            const id = raw.event_id;
            const fresh = mapper(raw);
            // Prefer the room's own copy for content: it carries edits and
            // redactions that arrived after the list was fetched. The counts
            // come from the fresh copy either way.
            const local = id ? room.findEventById(id) : undefined;
            return entryFor(local ?? fresh, fresh);
          })
          .filter((entry): entry is ThreadListEntry => !!entry);

        if (current !== generation.current) return;
        setThreads((prev) => mergeThreadItems(prev, entries));
        setNextBatch(res.end ?? null);
      } catch (e) {
        if (current !== generation.current) return;
        setError(e instanceof Error ? e.message : String(e));
        setNextBatch(null);
      } finally {
        if (current === generation.current) setLoading(false);
      }
    },
    [mx, room, filter, unsupported],
  );

  useEffect(() => {
    generation.current += 1;
    setThreads([]);
    setNextBatch(undefined);
    loadPage(null);
  }, [loadPage]);

  useEffect(() => {
    const myUserId = mx.getUserId();

    const handleTimeline: EventTimelineSetHandlerMap[RoomEvent.Timeline] = (
      mEvent,
      eventRoom,
      toStartOfTimeline,
      removed,
      data,
    ) => {
      if (eventRoom?.roomId !== room.roomId || !data.liveEvent || toStartOfTimeline) return;
      if (!isThreadReply(mEvent)) return;
      const rootId = mEvent.threadRootId;
      if (!rootId) return;

      const bump = (root: MatrixEvent) => {
        setThreads((prev) => {
          const previous = prev.find((entry) => entry.rootId === rootId);
          const known = !!previous;
          // "My threads" lists threads you started or replied in.
          if (
            !known &&
            filter === ThreadListFilter.Mine &&
            mEvent.getSender() !== myUserId &&
            root.getSender() !== myUserId
          ) {
            return prev;
          }
          const previousBundle =
            previous?.bundle ??
            root.getServerAggregatedRelation<ThreadBundle>(THREAD_RELATION_TYPE.name);
          const bundle: ThreadBundle = {
            ...previousBundle,
            count: (previousBundle?.count ?? 0) + 1,
            latest_event: {
              event_id: mEvent.getId(),
              origin_server_ts: mEvent.getTs(),
              sender: mEvent.getSender(),
            },
          };
          return mergeThreadItems(prev, [{ rootId, root, bundle, activityTs: mEvent.getTs() }]);
        });
      };

      const root = room.findEventById(rootId);
      if (root) {
        bump(root);
        return;
      }
      mx.fetchRoomEvent(room.roomId, rootId)
        .then((raw) => bump(mx.getEventMapper()(raw)))
        .catch(() => undefined);
    };

    room.on(RoomEvent.Timeline, handleTimeline);
    return () => {
      room.removeListener(RoomEvent.Timeline, handleTimeline);
    };
  }, [mx, room, filter]);

  return {
    threads,
    loading,
    unsupported,
    error,
    canPaginate: !!nextBatch && !loading,
    paginate: useCallback(() => {
      if (nextBatch && !loading) loadPage(nextBatch);
    }, [nextBatch, loading, loadPage]),
  };
};
