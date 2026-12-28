import { MediaItem } from '../../../hooks/useRoomMedia';

/**
 * The room's media in conversation order — oldest first — which is the order
 * the feed is read in. `items` arrives newest-first from the scan, the order
 * the gallery grid wants.
 *
 * Reversed by *post*, not by entry. One event can carry several pictures — an
 * MSC4274 gallery, or a linked post with four images — and those entries share
 * a timestamp, so a blanket `reverse()` turned the post's own pictures back to
 * front too. Tapping the first picture of a four-image preview then dropped
 * the reader on the last of the four, where Down left the post at once and Up
 * walked the other three: "up goes to the next one, down goes to the previous
 * one", even though the posts themselves were the right way round. Entries of
 * one event are contiguous here (same ts, stable sort), so grouping on
 * `eventId` while walking is enough to keep each post intact.
 */
export const toFeedOrder = (items: MediaItem[]): MediaItem[] => {
  const posts: MediaItem[][] = [];
  items.forEach((item) => {
    const last = posts[posts.length - 1];
    if (last && last[0].eventId === item.eventId) last.push(item);
    else posts.push([item]);
  });
  return posts.reverse().flat();
};

/** The page the feed opens on: the exact entry, else its message, else the newest. */
export const initialFeedIndex = (
  feedItems: MediaItem[],
  itemKey?: string,
  eventId?: string,
): number => {
  if (itemKey) {
    const exact = feedItems.findIndex((item) => item.key === itemKey);
    if (exact >= 0) return exact;
  }
  if (eventId) {
    const index = feedItems.findIndex((item) => item.eventId === eventId);
    if (index >= 0) return index;
  }
  // Nothing to go on, or the walk gave up: the newest attachment is the one
  // nearest the conversation the reader came from, and it is at the end.
  return Math.max(0, feedItems.length - 1);
};

/**
 * The scan's list with entries the caller already has folded in, newest first.
 *
 * The scan's own copy of an entry wins; the two share a `key`.
 */
export const withSeedItems = (items: MediaItem[], seeds: MediaItem[]): MediaItem[] => {
  const known = new Set(items.map((item) => item.key));
  const extra = seeds.filter((item) => !known.has(item.key));
  if (extra.length === 0) return items;
  return [...items, ...extra].sort((a, b) => b.ts - a.ts);
};

export type FeedPosition = {
  activeIndex: number;
  /** The page on screen has its media, or has given up on it. */
  activeSettled: boolean;
  /** The feed is still walking history towards the attachment it was opened on. */
  searching: boolean;
};

/**
 * Whether a page may start fetching its media.
 *
 * The neighbours are fetched ahead so that a flick lands on a picture, but only
 * after the one being looked at: side by side they share one connection, and
 * the picture somebody tapped arrived last of three. While the feed is still
 * searching, no page on hand is the one that was asked for.
 */
export const mayLoadPage = (
  index: number,
  { activeIndex, activeSettled, searching }: FeedPosition,
): boolean => !searching && (index === activeIndex || activeSettled);
