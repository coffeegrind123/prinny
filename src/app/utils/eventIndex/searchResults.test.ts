import { describe, expect, it, vi } from 'vitest';
import type { IEventWithRoomId } from 'matrix-js-sdk';
import type { ResultItem } from '../../features/message-search/useMessageSearch';
import { MergedSearch, SearchSource, groupItems, indexPageToResult } from './searchResults';

const item = (id: string, ts: number, roomId = '!a:t', rank = 0): ResultItem => ({
  rank,
  event: { event_id: id, room_id: roomId, origin_server_ts: ts } as IEventWithRoomId,
  context: { events_before: [], events_after: [], profile_info: {} },
});

/** A source serving `items` in pages of `size`. */
const source = (items: ResultItem[], size: number, count = items.length, highlight = 'x') =>
  vi.fn<SearchSource>(async (next) => {
    const start = next ? Number(next) : 0;
    const end = start + size;
    return {
      items: items.slice(start, end),
      next: end < items.length ? String(end) : undefined,
      count,
      highlights: [highlight],
    };
  });

const ids = (r: { groups: { items: ResultItem[] }[] }) =>
  r.groups.flatMap((g) => g.items.map((i) => i.event.event_id));

describe('groupItems', () => {
  it('groups consecutive results of a room', () => {
    const groups = groupItems([item('$1', 3), item('$2', 2), item('$3', 1, '!b:t'), item('$4', 0)]);
    expect(groups.map((g) => [g.roomId, g.items.length])).toEqual([
      ['!a:t', 2],
      ['!b:t', 1],
      ['!a:t', 1],
    ]);
    expect(new Set(groups.map((g) => g.key)).size).toBe(3);
  });
});

describe('indexPageToResult', () => {
  it('carries the offset on as the next token', () => {
    const page = {
      count: 30,
      highlights: ['cat'],
      nextOffset: 20,
      results: [{ rank: 1, result: item('$1', 1).event, context: item('$1', 1).context }],
    };
    expect(indexPageToResult(page)).toMatchObject({
      count: 30,
      nextToken: '20',
      highlights: ['cat'],
    });
    expect(indexPageToResult({ ...page, nextOffset: null }).nextToken).toBeUndefined();
  });
});

describe('MergedSearch', () => {
  it('interleaves by time across pages without reordering', async () => {
    const server = source([item('$s9', 9), item('$s5', 5), item('$s1', 1)], 2);
    const local = source([item('$l8', 8), item('$l7', 7), item('$l2', 2)], 1, 3, 'y');
    const merged = new MergedSearch(server, local, 'recent', 4);

    const first = await merged.page(0);
    expect(ids(first)).toEqual(['$s9', '$l8', '$l7', '$s5']);
    expect(first.nextToken).toBe('1');
    expect(first.count).toBe(6);
    expect(first.highlights.sort()).toEqual(['x', 'y']);

    const second = await merged.page(1);
    expect(ids(second)).toEqual(['$l2', '$s1']);
    expect(second.nextToken).toBeUndefined();
  });

  it('fetches no further than a page needs', async () => {
    const server = source(
      Array.from({ length: 50 }, (_, i) => item(`$s${i}`, 1000 - i)),
      10,
    );
    const local = source([item('$l', 1)], 10);
    const merged = new MergedSearch(server, local, 'recent', 5);
    await merged.page(0);
    expect(server).toHaveBeenCalledTimes(1);
    expect(local).toHaveBeenCalledTimes(1);
  });

  it('alternates when ordered by relevance', async () => {
    const server = source([item('$s1', 1), item('$s2', 2)], 10);
    const local = source([item('$l1', 5), item('$l2', 6), item('$l3', 7)], 10);
    const page = await new MergedSearch(server, local, 'rank', 10).page(0);
    expect(ids(page)).toEqual(['$s1', '$l1', '$s2', '$l2', '$l3']);
  });

  it('works with one side empty, and leaves count unset when neither knows it', async () => {
    const empty = vi.fn<SearchSource>(async () => ({ items: [], highlights: [] }));
    const local = vi.fn<SearchSource>(async () => ({ items: [item('$l', 1)], highlights: [] }));
    const page = await new MergedSearch(empty, local, 'recent').page(0);
    expect(ids(page)).toEqual(['$l']);
    expect(page.count).toBeUndefined();
    expect(page.nextToken).toBeUndefined();
  });

  it('refuses pages out of order', async () => {
    const merged = new MergedSearch(source([], 1), source([], 1), 'recent');
    await expect(merged.page(1)).rejects.toThrow(/in order/);
  });
});
