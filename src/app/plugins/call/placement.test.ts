import { describe, expect, it } from 'vitest';
import { callEmbedPlacement } from './placement';

// A slot measured the way the browser reported it live: the room view starts
// after the 66 px icon rail and the room list, inside PageRoot, which is
// `position: relative` (for the mobile swipe layers) and starts at x = 66.
const slot = (rect: { x: number; y: number }, offset: { left: number; top: number }) => ({
  offsetLeft: offset.left,
  offsetTop: offset.top,
  clientLeft: 0,
  clientTop: 0,
  clientWidth: 1077,
  clientHeight: 472,
  getBoundingClientRect: () =>
    ({ x: rect.x, y: rect.y, left: rect.x, top: rect.y, width: 1077, height: 472 }) as DOMRect,
});

describe('callEmbedPlacement', () => {
  it('places the fixed embed at the slot on screen, not relative to a positioned ancestor', () => {
    // offsetLeft counts from PageRoot (257); `position: fixed` counts from the
    // viewport (323). Using the offset put the call 66 px over the room list.
    expect(callEmbedPlacement(slot({ x: 323, y: 54 }, { left: 257, top: 54 }))).toEqual({
      top: 54,
      left: 323,
      width: 1077,
      height: 472,
    });
  });

  it('keeps the size of the content box', () => {
    const borders = {
      ...slot({ x: 100, y: 20 }, { left: 100, top: 20 }),
      clientLeft: 1,
      clientTop: 1,
    };
    // Inside a 1 px border: the content starts one pixel in.
    expect(callEmbedPlacement(borders)).toEqual({ top: 21, left: 101, width: 1077, height: 472 });
  });
});
