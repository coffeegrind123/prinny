export type AnchorPoint<T> = {
  el: T;
  /** Position in the scroller's content, in the layout the reading was taken in. */
  top: number;
};

export type AnchorRow<T> = AnchorPoint<T> & { bottom: number };

/** Where the rows around the viewport were, the last time anyone looked. */
export type AnchorReading<T> = {
  /** In document order. Only the rows near the viewport, not the whole list. */
  rows: AnchorRow<T>[];
  /** `rows[0]` is the first row of the list, so nothing above it was left out. */
  atListStart: boolean;
  scrollHeight: number;
  clientHeight: number;
  /** The deepest element inside the row that crossed the top edge. */
  inner?: AnchorPoint<T> & { rowEl: T };
};

/**
 * What a reader at `position` was looking at in the layout `reading` describes.
 *
 * `position` need not be where the reader was when it was taken. Content
 * positions do not depend on the scroll, so a reading stays valid while the
 * reader scrolls, and only a layout change makes it differ from the present:
 *
 *     reading          reader scrolls up     a card grows in row 1
 *     row 1   0        row 1   0             row 1   0
 *     row 2 100        row 2 100 <- top      row 2 300   = pushed by 200
 *     row 3 200 <- top row 3 200             row 3 400
 *
 * Throwing the reading away because the position changed is what lost the 200.
 */
export const findAnchor = <T>(
  reading: AnchorReading<T>,
  position: number,
  isConnected: (el: T) => boolean,
): AnchorPoint<T> | undefined => {
  const { rows, atListStart, inner } = reading;
  if (rows.length === 0) return undefined;
  if (position < rows[0].top && !atListStart) return undefined;

  const row = rows.find((r) => r.bottom > position);
  if (!row) return undefined;

  if (inner && inner.rowEl === row.el && inner.top <= position && isConnected(inner.el)) {
    return { el: inner.el, top: inner.top };
  }
  return isConnected(row.el) ? { el: row.el, top: row.top } : undefined;
};

/**
 * Whether a reader at `position` was within `px` of the end in the layout
 * `reading` describes, that is, before the growth being settled.
 */
export const wasNearEnd = <T>(reading: AnchorReading<T>, position: number, px: number): boolean =>
  reading.scrollHeight - position - reading.clientHeight < px;
