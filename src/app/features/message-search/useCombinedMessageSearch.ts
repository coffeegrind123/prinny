import { SearchOrderBy } from 'matrix-js-sdk';
import { useCallback, useRef } from 'react';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useEventIndex } from '../../utils/eventIndex/activeIndexer';
import { MergedSearch, SearchSource, indexHitsToItems } from '../../utils/eventIndex/searchResults';
import { MessageSearchParams, SearchResult, useMessageSearch } from './useMessageSearch';
import { PAGE_SIZE } from './useClientRoomSearch';

/**
 * Message search across rooms: the homeserver's `/search` for what it can
 * read, plus the desktop search index for the encrypted rooms it cannot,
 * merged into one list (`MergedSearch`). Without an open index this is the
 * homeserver search alone, as before.
 *
 * Returns the search function and whether the index takes part, which belongs
 * in the query key.
 */
export const useCombinedMessageSearch = (params: MessageSearchParams) => {
  const mx = useMatrixClient();
  const serverSearch = useMessageSearch(params);
  const { indexer, status } = useEventIndex();
  const indexReady = !!indexer && status.state === 'ready';
  const mergedRef = useRef<MergedSearch | null>(null);

  const search = useCallback(
    async (nextBatch?: string, signal?: AbortSignal): Promise<SearchResult> => {
      const { term, rooms, senders, containsUrl, order } = params;
      if (!indexReady || !indexer || !term) return serverSearch(nextBatch, signal);

      // Which of the searched rooms the index can add to.
      let roomIds: string[] | undefined;
      if (rooms) {
        roomIds = rooms.filter((roomId) => mx.getRoom(roomId)?.hasEncryptionStateEvent());
        if (roomIds.length === 0) return serverSearch(nextBatch, signal);
      }

      if (!nextBatch) {
        const server: SearchSource = async (next, sig) => {
          const page = await serverSearch(next, sig);
          return {
            items: page.groups.flatMap((group) => group.items),
            next: page.nextToken,
            count: page.count,
            highlights: page.highlights,
          };
        };
        const local: SearchSource = async (next) => {
          const page = await indexer.backend.search({
            term,
            roomIds,
            senders,
            hasUrl: containsUrl,
            order: order === SearchOrderBy.Rank ? 'rank' : 'recent',
            limit: PAGE_SIZE,
            offset: next ? Number(next) : 0,
            contextBefore: 1,
            contextAfter: 1,
          });
          return {
            items: indexHitsToItems(page),
            next: page.nextOffset != null ? String(page.nextOffset) : undefined,
            count: page.count,
            highlights: page.highlights,
          };
        };
        mergedRef.current = new MergedSearch(
          server,
          local,
          order === SearchOrderBy.Rank ? 'rank' : 'recent',
          PAGE_SIZE,
        );
      }

      const merged = mergedRef.current;
      if (!merged) return serverSearch(nextBatch, signal);
      return merged.page(nextBatch ? Number(nextBatch) : 0, signal);
    },
    [params, indexReady, indexer, serverSearch, mx],
  );

  return { search, indexed: indexReady };
};
