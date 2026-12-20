import type {
  ResultGroup,
  ResultItem,
  SearchResult,
} from '../../features/message-search/useMessageSearch';
import type { IndexSearchPage } from './api';

/**
 * Index results in the shape the search views already render, and the merge
 * of homeserver and index results for a search across rooms.
 */

/** Consecutive results from one room form one group, as the server path does. */
export const groupItems = (items: ResultItem[]): ResultGroup[] => {
  const groups: ResultGroup[] = [];
  items.forEach((item) => {
    const roomId = item.event.room_id;
    const last = groups[groups.length - 1];
    if (last && last.roomId === roomId) {
      last.items.push(item);
      return;
    }
    groups.push({ key: `${roomId}/${item.event.event_id}`, roomId, items: [item] });
  });
  return groups;
};

export const indexHitsToItems = (page: IndexSearchPage): ResultItem[] =>
  page.results.map((hit) => ({ rank: hit.rank, event: hit.result, context: hit.context }));

export const indexPageToResult = (page: IndexSearchPage): SearchResult => ({
  count: page.count,
  highlights: page.highlights,
  groups: groupItems(indexHitsToItems(page)),
  nextToken: page.nextOffset != null ? String(page.nextOffset) : undefined,
});

type SourcePage = { items: ResultItem[]; next?: string; count?: number; highlights: string[] };

/** One side of a merged search: fetches the page after `next` (undefined = first). */
export type SearchSource = (next: string | undefined, signal?: AbortSignal) => Promise<SourcePage>;

type SourceState = {
  fetch: SearchSource;
  buffer: ResultItem[];
  next?: string;
  started: boolean;
  done: boolean;
  count?: number;
};

export type MergeOrder = 'recent' | 'rank';

/**
 * Merges two paged result lists into pages of `pageSize`, without loading
 * more of either side than the page needs.
 *
 * - `recent`: one list ordered by time, newest first. A result is only taken
 *   once the other side has shown what it has at least that new, so a page
 *   never shows an older result above a newer one that arrives later.
 * - `rank`: the two sides' relevance scores do not compare (Synapse ranks with
 *   PostgreSQL or SQLite full-text, the index with BM25), so they alternate,
 *   each in its own relevance order.
 *
 * Pages must be asked for in order; asking for the first page again starts over.
 */
export class MergedSearch {
  private readonly sides: [SourceState, SourceState];

  private readonly order: MergeOrder;

  private readonly pageSize: number;

  private turn = 0;

  private highlights = new Set<string>();

  private pagesServed = 0;

  constructor(a: SearchSource, b: SearchSource, order: MergeOrder, pageSize = 20) {
    const side = (fetch: SearchSource): SourceState => ({
      fetch,
      buffer: [],
      started: false,
      done: false,
    });
    this.sides = [side(a), side(b)];
    this.order = order;
    this.pageSize = pageSize;
  }

  private async refill(side: SourceState, signal?: AbortSignal) {
    if (side.buffer.length > 0 || side.done) return;
    const page = await side.fetch(side.started ? side.next : undefined, signal);
    side.started = true;
    side.buffer.push(...page.items);
    side.next = page.next;
    side.done = !page.next;
    if (page.count !== undefined) side.count = page.count;
    page.highlights.forEach((h) => this.highlights.add(h));
  }

  private pick(): ResultItem | undefined {
    const [a, b] = this.sides;
    const headA = a.buffer[0];
    const headB = b.buffer[0];
    if (!headA && !headB) return undefined;
    if (!headA) return b.buffer.shift();
    if (!headB) return a.buffer.shift();

    if (this.order === 'rank') {
      const side = this.sides[this.turn];
      this.turn = 1 - this.turn;
      return side.buffer.shift();
    }

    return headA.event.origin_server_ts >= headB.event.origin_server_ts
      ? a.buffer.shift()
      : b.buffer.shift();
  }

  async page(pageIndex: number, signal?: AbortSignal): Promise<SearchResult> {
    if (pageIndex !== this.pagesServed) {
      throw new Error(
        `merged search pages must be read in order (asked ${pageIndex}, at ${this.pagesServed})`,
      );
    }

    const items: ResultItem[] = [];
    while (items.length < this.pageSize) {
      // Both sides must show their next result before either is taken.
      await Promise.all(this.sides.map((side) => this.refill(side, signal)));
      const next = this.pick();
      if (!next) break;
      items.push(next);
    }
    this.pagesServed += 1;

    const more = this.sides.some((side) => side.buffer.length > 0 || !side.done);
    const counts = this.sides.map((side) => side.count);
    return {
      groups: groupItems(items),
      highlights: Array.from(this.highlights),
      count: counts.every((c) => c === undefined)
        ? undefined
        : counts.reduce<number>((sum, c) => sum + (c ?? 0), 0),
      nextToken: more ? String(this.pagesServed) : undefined,
    };
  }
}
