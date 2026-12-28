import { describe, expect, it } from 'vitest';
import type { MediaItem } from '../../../hooks/useRoomMedia';
import { initialFeedIndex, mayLoadPage, toFeedOrder, withSeedItems } from './feedOrder';

const item = (key: string, ts: number, eventId = key) => ({ key, eventId, ts }) as MediaItem;
const keys = (items: MediaItem[]) => items.map(({ key }) => key);

describe('toFeedOrder', () => {
  it('puts the oldest message first and keeps the pictures of one message in order', () => {
    const items = [item('c', 3), item('b1', 2, 'b'), item('b2', 2, 'b'), item('a', 1)];
    expect(keys(toFeedOrder(items))).toEqual(['a', 'b1', 'b2', 'c']);
  });
});

describe('initialFeedIndex', () => {
  const feed = [item('a', 1), item('b1', 2, 'b'), item('b2', 2, 'b'), item('c', 3)];

  it('opens on the exact entry, then on its message, then on the newest', () => {
    expect(initialFeedIndex(feed, 'b2', 'b')).toBe(2);
    expect(initialFeedIndex(feed, undefined, 'b')).toBe(1);
    expect(initialFeedIndex(feed, 'gone', 'b')).toBe(1);
    expect(initialFeedIndex(feed, undefined, 'gone')).toBe(3);
    expect(initialFeedIndex([], undefined, 'gone')).toBe(0);
  });
});

describe('withSeedItems', () => {
  it('shows an attachment the scan has not reached, in its place', () => {
    const merged = withSeedItems([item('d', 4), item('b', 2)], [item('c', 3)]);
    expect(keys(merged)).toEqual(['d', 'c', 'b']);
  });

  it('returns the same list once the scan has the entry', () => {
    const items = [item('d', 4), item('c', 3)];
    expect(withSeedItems(items, [item('c', 3)])).toBe(items);
  });
});

describe('mayLoadPage', () => {
  it('lets the neighbours load only after the page on screen', () => {
    const waiting = { activeIndex: 4, activeSettled: false, searching: false };
    expect([3, 4, 5].map((index) => mayLoadPage(index, waiting))).toEqual([false, true, false]);
    const settled = { ...waiting, activeSettled: true };
    expect([3, 4, 5].map((index) => mayLoadPage(index, settled))).toEqual([true, true, true]);
  });

  it('loads nothing while the attachment asked for is still being looked for', () => {
    const searching = { activeIndex: 0, activeSettled: true, searching: true };
    expect(mayLoadPage(0, searching)).toBe(false);
  });
});
