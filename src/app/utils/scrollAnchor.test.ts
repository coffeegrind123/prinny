import { describe, expect, it } from 'vitest';
import { AnchorReading, findAnchor, wasNearEnd } from './scrollAnchor';

// Ten rows of 100px. The reader is at 450, so row 4 crosses the top edge.
const reading = (over: Partial<AnchorReading<string>> = {}): AnchorReading<string> => ({
  rows: Array.from({ length: 10 }, (_, i) => ({
    el: `row${i}`,
    top: i * 100,
    bottom: (i + 1) * 100,
  })),
  atListStart: false,
  scrollHeight: 1000,
  clientHeight: 300,
  inner: { rowEl: 'row4', el: 'card', top: 420 },
  ...over,
});

const allConnected = () => true;

describe('findAnchor', () => {
  it('uses the element inside the row at the top edge', () => {
    expect(findAnchor(reading(), 450, allConnected)).toEqual({ el: 'card', top: 420 });
  });

  // The jump: a preview lands in the same frame as a scroll. The old reading
  // was thrown away because the position had changed; it still answers.
  it('answers for a position the reader has scrolled to since the reading', () => {
    expect(findAnchor(reading(), 330, allConnected)).toEqual({ el: 'row3', top: 300 });
    expect(findAnchor(reading(), 610, allConnected)).toEqual({ el: 'row6', top: 600 });
  });

  it('falls back to the row when the inner element starts below the position', () => {
    expect(findAnchor(reading(), 410, allConnected)).toEqual({ el: 'row4', top: 400 });
  });

  it('falls back to the row when the inner element was replaced', () => {
    expect(findAnchor(reading(), 450, (el) => el !== 'card')).toEqual({ el: 'row4', top: 400 });
  });

  it('gives up when the row itself is gone', () => {
    expect(findAnchor(reading(), 330, (el) => el !== 'row3')).toBeUndefined();
  });

  it('gives up outside the rows that were read', () => {
    const rows = reading().rows.slice(3);
    expect(findAnchor(reading({ rows }), 250, allConnected)).toBeUndefined();
    expect(findAnchor(reading(), 1000, allConnected)).toBeUndefined();
  });

  it('uses the first row of the list for a reader above it', () => {
    const rows = reading().rows.slice(3);
    expect(findAnchor(reading({ rows, atListStart: true }), 250, allConnected)).toEqual({
      el: 'row3',
      top: 300,
    });
  });
});

describe('wasNearEnd', () => {
  // A room opens at 700 of 1000, then its previews load both above and below
  // the reader. The distance is large by the time anyone looks, but the reader
  // was at the end, and correcting for the growth above would take them off it.
  it('answers from the layout before the growth', () => {
    expect(wasNearEnd(reading(), 700, 120)).toBe(true);
    expect(wasNearEnd(reading(), 600, 120)).toBe(true);
  });

  it('is false for a reader who has scrolled up', () => {
    expect(wasNearEnd(reading(), 580, 120)).toBe(false);
    expect(wasNearEnd(reading(), 450, 120)).toBe(false);
  });

  it('exempts nobody in a list without a live end', () => {
    expect(wasNearEnd(reading(), 700, 0)).toBe(false);
  });
});
