import { Direction, EventType, MatrixEvent, Room } from 'matrix-js-sdk';
import { useCallback, useEffect, useRef } from 'react';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import type { EventIndexer } from '../../utils/eventIndex/EventIndexer';
import { groupItems, indexHitsToItems } from '../../utils/eventIndex/searchResults';
import { ClientScanProgress, PAGE_SIZE, eventMatches, groupMatches } from './useClientRoomSearch';
import { SearchResult } from './useMessageSearch';

/**
 * In-room search of an encrypted room through the desktop search index.
 *
 * Pages come from the index first, newest first. When the crawler has not yet
 * read the room back to its start, the search then reads on by itself from
 * where the crawler is (the room's oldest outstanding checkpoint), the same
 * scan `useClientRoomSearch` does from the live timeline, so a search never
 * waits for the crawler and never walks history the index already holds.
 */

/** Events per `/messages` request in the scan phase. */
const SCAN_LIMIT = 100;
/** Requests one page may make in the scan phase; see useClientRoomSearch. */
const MAX_REQUESTS_PER_PAGE = 2;

type Cursor = {
  term: string;
  phase: 'index' | 'scan' | 'done';
  /** Index offset of the next page. */
  offset: number;
  /** Ids already returned, so the scan never repeats an indexed result. */
  returned: Set<string>;
  /** Total matches the index reported. */
  indexCount: number;
  scanToken?: string;
  scanned: number;
  /** Scan matches not yet returned, newest first. */
  scanMatches: MatrixEvent[];
  scanMatchCount: number;
  scanExhausted: boolean;
};

export const useIndexedRoomSearch = (
  indexer: EventIndexer | null,
  room: Room,
  term?: string,
  onProgress?: (progress: ClientScanProgress) => void,
) => {
  const mx = useMatrixClient();
  const cursorRef = useRef<Cursor | null>(null);
  const onProgressRef = useRef(onProgress);
  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  return useCallback(
    async (nextBatch?: string, signal?: AbortSignal): Promise<SearchResult> => {
      const needle = term?.toLowerCase().trim();
      if (!term || !needle || !indexer) return { highlights: [], groups: [] };
      const words = needle.split(/\s+/).filter(Boolean);

      // A first page starts over: a new term, or the query refetching.
      if (!nextBatch || !cursorRef.current || cursorRef.current.term !== term) {
        cursorRef.current = {
          term,
          phase: 'index',
          offset: 0,
          returned: new Set(),
          indexCount: 0,
          scanned: 0,
          scanMatches: [],
          scanMatchCount: 0,
          scanExhausted: false,
        };
      }
      const cursor = cursorRef.current;

      const report = () => {
        if (signal?.aborted) return;
        onProgressRef.current?.({
          scanned: cursor.scanned,
          matches: cursor.indexCount + cursor.scanMatchCount,
          exhausted: cursor.phase === 'done',
        });
      };

      if (cursor.phase === 'index') {
        const page = await indexer.backend.search({
          term,
          roomIds: [room.roomId],
          order: 'recent',
          limit: PAGE_SIZE,
          offset: cursor.offset,
          contextBefore: 0,
          contextAfter: 0,
        });
        if (signal?.aborted) throw new DOMException('Search cancelled', 'AbortError');

        cursor.indexCount = page.count;
        cursor.offset += page.results.length;
        page.results.forEach((hit) => cursor.returned.add(hit.result.event_id));

        if (page.nextOffset == null) {
          const coverage = indexer.coverage(room.roomId);
          if (coverage.complete || !coverage.resumeToken) {
            cursor.phase = 'done';
          } else {
            cursor.phase = 'scan';
            cursor.scanToken = coverage.resumeToken;
          }
        }
        report();

        return {
          highlights: page.highlights.length > 0 ? page.highlights : words,
          groups: groupItems(indexHitsToItems(page)),
          nextToken: cursor.phase === 'done' ? undefined : 'more',
        };
      }

      if (cursor.phase === 'scan') {
        let requests = 0;
        while (
          !signal?.aborted &&
          cursor.scanMatches.length < PAGE_SIZE &&
          !cursor.scanExhausted &&
          requests < MAX_REQUESTS_PER_PAGE
        ) {
          const token = cursor.scanToken;
          if (!token) {
            cursor.scanExhausted = true;
            break;
          }
          requests += 1;

          let res: Awaited<ReturnType<typeof mx.createMessagesRequest>>;
          try {
            res = await mx.createMessagesRequest(
              room.roomId,
              token,
              SCAN_LIMIT,
              Direction.Backward,
            );
          } catch {
            cursor.scanExhausted = true;
            break;
          }

          const mapper = mx.getEventMapper({ preventReEmit: true, decrypt: true });
          const events = res.chunk.map(mapper);
          await Promise.all(
            events.map((mEvent) =>
              mEvent.isEncrypted() && mEvent.getType() === EventType.RoomMessageEncrypted
                ? mx.decryptEventIfNeeded(mEvent, { emit: false }).catch(() => undefined)
                : undefined,
            ),
          );

          cursor.scanned += events.length;
          events.forEach((mEvent) => {
            const id = mEvent.getId();
            if (!id || cursor.returned.has(id)) return;
            if (!eventMatches(mEvent, needle, words)) return;
            cursor.returned.add(id);
            cursor.scanMatches.push(mEvent);
            cursor.scanMatchCount += 1;
          });

          cursor.scanToken = res.end;
          if (res.chunk.length === 0 || !res.end) cursor.scanExhausted = true;
          report();
        }

        if (signal?.aborted) throw new DOMException('Search cancelled', 'AbortError');

        const pageEvents = cursor.scanMatches.splice(0, PAGE_SIZE);
        if (cursor.scanExhausted && cursor.scanMatches.length === 0) cursor.phase = 'done';
        report();

        return {
          highlights: words,
          groups: groupMatches(pageEvents, room.roomId),
          nextToken: cursor.phase === 'done' ? undefined : 'more',
        };
      }

      return { highlights: words, groups: [] };
    },
    [mx, indexer, room, term],
  );
};
