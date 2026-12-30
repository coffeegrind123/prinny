/** The wheel and pinch bounds. */
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;
/** Zooming out ends at the fitted picture; a trackpad's small steps would stop just short of it. */
const FIT_SNAP = 1.01;
/** Wheel distance, in pixels, that zooms by a factor of e. A mouse's notch is 100 to 120. */
const WHEEL_ZOOM_PX = 300;
/** A pause this long between wheel events starts a new scroll. */
const WHEEL_GESTURE_GAP_MS = 300;

/** `scale(zoom) translate(translateX, translateY)` around the stage's centre. */
export type StageView = { zoom: number; translateX: number; translateY: number };
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** The whole picture, centred. */
export const FIT: StageView = { zoom: 1, translateX: 0, translateY: 0 };

const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value));

export const clampZoom = (zoom: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

/**
 * Zoom by one wheel event, keeping the point of the picture under the cursor where it is.
 *
 * `at` is measured from the stage's centre and `size` is the fitted picture's. The pan is limited so
 * that the picture always covers the area it fills at 1x. Zooming in at a point on the picture never
 * reaches that limit; zooming out, it brings the picture back to the centre step by step.
 */
export const wheelZoom = (view: StageView, deltaY: number, at: Point, size: Size): StageView => {
  const zoom = clampZoom(view.zoom * Math.exp(-deltaY / WHEEL_ZOOM_PX));
  if (deltaY > 0 && zoom < FIT_SNAP) return FIT;

  const shift = 1 / zoom - 1 / view.zoom;
  const slack = (zoom - 1) / (2 * zoom);
  return {
    zoom,
    translateX: clamp(view.translateX + at.x * shift, size.width * slack),
    translateY: clamp(view.translateY + at.y * shift, size.height * slack),
  };
};

/**
 * Keeps one scroll doing what it started as, zooming or turning pages.
 *
 * What is under the cursor changes in the middle of a scroll: zooming out shrinks the picture away
 * from it, and turning the page slides the next picture under it.
 */
export const createWheelLatch = () => {
  let zooms = false;
  let lastAt = -Infinity;
  return (now: number, wantsZoom: boolean): boolean => {
    if (now - lastAt > WHEEL_GESTURE_GAP_MS) zooms = wantsZoom;
    lastAt = now;
    return zooms;
  };
};
