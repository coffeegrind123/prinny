import { describe, expect, it } from 'vitest';
import { createWheelLatch, FIT, wheelZoom, ZOOM_MAX } from './stageView';

const size = { width: 400, height: 800 };
/** Where on the picture, from its centre, the screen point `at` falls. */
const under = (view: typeof FIT, at: { x: number; y: number }) => ({
  x: at.x / view.zoom - view.translateX,
  y: at.y / view.zoom - view.translateY,
});

describe('wheelZoom', () => {
  it('keeps the point under the cursor still while zooming in', () => {
    const at = { x: 150, y: -300 };
    let view = FIT;
    for (let notch = 0; notch < 3; notch += 1) {
      view = wheelZoom(view, -120, at, size);
      expect(under(view, at).x).toBeCloseTo(150);
      expect(under(view, at).y).toBeCloseTo(-300);
    }
    expect(view.zoom).toBeGreaterThan(2);
  });

  it('comes back to the fitted picture, centred, and stops there', () => {
    let view = wheelZoom(FIT, -500, { x: 150, y: 300 }, size);
    view = wheelZoom(view, 499, { x: -100, y: -200 }, size);
    expect(view).toEqual(FIT);
    expect(wheelZoom(view, 120, { x: 10, y: 10 }, size)).toEqual(FIT);
  });

  it('does not jump to the centre on the last step out', () => {
    let view = wheelZoom(FIT, -600, { x: 200, y: 400 }, size);
    view = wheelZoom(view, 580, { x: -200, y: -400 }, size);
    expect(view.zoom).toBeGreaterThan(1);
    expect(Math.abs(view.translateX * view.zoom)).toBeLessThanOrEqual(
      ((view.zoom - 1) * size.width) / 2 + 1e-6,
    );
  });

  it('gets off 1x with the small steps a trackpad sends, and stops at the limit', () => {
    expect(wheelZoom(FIT, -1, { x: 0, y: 0 }, size).zoom).toBeGreaterThan(1);
    expect(wheelZoom(FIT, -5000, { x: 0, y: 0 }, size).zoom).toBe(ZOOM_MAX);
  });
});

describe('createWheelLatch', () => {
  it('keeps one scroll doing what it started as', () => {
    const latch = createWheelLatch();
    // The picture shrinks away from the cursor: still zooming, not turning the page.
    expect(latch(1000, true)).toBe(true);
    expect(latch(1100, false)).toBe(true);
    expect(latch(1350, false)).toBe(true);
    // A new page's picture slides under the cursor: still turning pages.
    expect(latch(3000, false)).toBe(false);
    expect(latch(3100, true)).toBe(false);
  });

  it('decides again after a pause', () => {
    const latch = createWheelLatch();
    expect(latch(1000, false)).toBe(false);
    expect(latch(2000, true)).toBe(true);
    expect(latch(3000, false)).toBe(false);
  });
});
