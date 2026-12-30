import {
  CSSProperties,
  MouseEventHandler,
  ReactEventHandler,
  TouchEvent as ReactTouchEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { clampZoom, createWheelLatch, FIT, StageView, wheelZoom, ZOOM_MAX } from './stageView';

/** What the Zoom button jumps to with no more detail to show. */
const ZOOM_SNAP = 2.5;
/** An image is worth showing at its own size only when that is a visible step up. */
const WORTH_ORIGINAL = 1.05;
/** `MouseEvent.button` of the button that drags; the right one opens the menu. */
const PRIMARY_BUTTON = 0;

type Gesture = {
  baseDist: number;
  baseZoom: number;
  lastX: number;
  lastY: number;
  fingers: 1 | 2;
};

/** Zooming back out re-centres: a picture that fits the stage has nowhere to be panned to. */
const withZoom = (view: StageView, zoom: number): StageView =>
  zoom === 1 ? FIT : { ...view, zoom };

const panBy = (view: StageView, dx: number, dy: number): StageView =>
  view.zoom === 1
    ? view
    : {
        ...view,
        translateX: view.translateX + dx / view.zoom,
        translateY: view.translateY + dy / view.zoom,
      };

// One for all stages: a scroll through the feed runs over several pages, each with its own.
const latchWheel = createWheelLatch();

/** Whether the wheel is over something of its own to scroll, such as an expanded caption. */
const scrollsItself = (target: EventTarget | null, stage: HTMLElement): boolean => {
  for (
    let el = target instanceof Element ? target : null;
    el && el !== stage;
    el = el.parentElement
  ) {
    if (el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === 'auto') return true;
  }
  return false;
};

/**
 * Zoom and pan of the picture on a viewer's stage. Every gesture lands on one surface laid over
 * the stage (`stageHandlers`) and is told apart by where it fell, on the picture or beside it.
 *
 * `enabled` is off for a video and for a spoiler still covered.
 */
export const useStageZoom = (enabled: boolean) => {
  const [view, setView] = useState(FIT);
  const { zoom } = view;
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  /**
   * How much the stage is already shrinking the picture to make it fit.
   *
   * A zoom figure means nothing without this. "150%" of a 6000px photo scaled
   * down to fit a laptop screen is still smaller than the file, so everything
   * shown to the user is expressed against the image's own size, and 100% means
   * one image pixel per device pixel.
   */
  const [fitScale, setFitScale] = useState(1);
  const mediaRef = useRef<HTMLElement | null>(null);
  const zoomedIn = zoom !== 1;
  // Read by the drag handlers, which are installed on the document and would
  // otherwise close over the zoom level they were installed at.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  // In a ref because every move event reads it, and re-rendering per touchmove
  // is what makes a pinch feel like it is fighting back.
  const gestureRef = useRef<Gesture | null>(null);

  /** Whether a point is on the media itself rather than beside it. */
  const hitMedia = useCallback((clientX: number, clientY: number): boolean => {
    const rect = mediaRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return false;
    return (
      clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
    );
  }, []);

  const toggleZoom = useCallback(() => {
    setView((current) => {
      if (current.zoom !== 1) return FIT;
      const original = fitScale > 0 ? 1 / fitScale : 1;
      return withZoom(
        current,
        original > WORTH_ORIGINAL ? Math.min(ZOOM_MAX, original) : ZOOM_SNAP,
      );
    });
  }, [fitScale]);

  const reset = useCallback(() => setView(FIT), []);
  /** For a new picture: the last one's fit would give it a wrong percentage. */
  const resetFit = useCallback(() => setFitScale(1), []);

  const handleImageLoad: ReactEventHandler<HTMLImageElement> = (evt) => {
    const img = evt.currentTarget;
    // `clientWidth` is the laid-out width at zoom 1 — the element is scaled by
    // a transform, which does not change layout.
    if (img.naturalWidth > 0 && img.clientWidth > 0) {
      setFitScale(img.clientWidth / img.naturalWidth);
    }
  };

  // Drag to pan, on the document so the gesture survives the pointer leaving
  // the image — which it does constantly at high zoom.
  const handleMouseDown: MouseEventHandler<HTMLElement> = (evt) => {
    if (evt.button !== PRIMARY_BUTTON) return;
    if (zoomRef.current === 1 || !hitMedia(evt.clientX, evt.clientY)) return;
    evt.preventDefault();
    const onMove = (moveEvt: MouseEvent) => {
      moveEvt.preventDefault();
      setView((current) => panBy(current, moveEvt.movementX, moveEvt.movementY));
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  // The wheel zooms over the picture, and beside it with Ctrl/⌘; elsewhere it is left to the feed,
  // which turns the page. Not a React handler: React listens for the wheel passively, so
  // `preventDefault` would do nothing and the page would turn as well. On the surface's parent, so
  // that the caption and buttons drawn over the picture count as the picture.
  useEffect(() => {
    const stage = surface?.parentElement;
    if (!stage) return undefined;
    const handleWheel = (evt: WheelEvent) => {
      // A sideways scroll.
      if (evt.deltaY === 0) return;
      if (scrollsItself(evt.target, stage)) return;
      const wantsZoom = evt.ctrlKey || evt.metaKey || hitMedia(evt.clientX, evt.clientY);
      const zooms = latchWheel(evt.timeStamp, enabled && wantsZoom);
      const media = mediaRef.current;
      if (!zooms || !enabled || !media) return;
      evt.preventDefault();
      const rect = stage.getBoundingClientRect();
      const at = {
        x: evt.clientX - (rect.left + rect.width / 2),
        y: evt.clientY - (rect.top + rect.height / 2),
      };
      // The laid-out size, which the zoom transform does not change. `deltaMode` is not read on
      // purpose: Firefox then reports the wheel in pixels, as the others do.
      const size = { width: media.offsetWidth, height: media.offsetHeight };
      setView((current) => wheelZoom(current, evt.deltaY, at, size));
    };
    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => stage.removeEventListener('wheel', handleWheel);
  }, [surface, enabled, hitMedia]);

  const handleDoubleClick: MouseEventHandler<HTMLElement> = (evt) => {
    if (!enabled || !hitMedia(evt.clientX, evt.clientY)) return;
    evt.preventDefault();
    toggleZoom();
  };

  const handleTouchStart = (evt: ReactTouchEvent<HTMLElement>) => {
    if (!enabled) return;
    const [t1, t2] = [evt.touches[0], evt.touches[1]];
    if (evt.touches.length === 2) {
      gestureRef.current = {
        baseDist: Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY),
        baseZoom: zoom,
        lastX: (t1.clientX + t2.clientX) / 2,
        lastY: (t1.clientY + t2.clientY) / 2,
        fingers: 2,
      };
      return;
    }
    if (evt.touches.length === 1 && zoomedIn && hitMedia(t1.clientX, t1.clientY)) {
      gestureRef.current = {
        baseDist: 0,
        baseZoom: zoom,
        lastX: t1.clientX,
        lastY: t1.clientY,
        fingers: 1,
      };
    }
  };

  const handleTouchMove = (evt: ReactTouchEvent<HTMLElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || evt.touches.length !== gesture.fingers) return;
    const [t1, t2] = [evt.touches[0], evt.touches[1]];

    if (gesture.fingers === 2) {
      if (gesture.baseDist === 0) return;
      // Suppress the browser's own pinch-zoom, which would otherwise scale the
      // whole app around our scaled image.
      evt.preventDefault();
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const pinched = clampZoom(gesture.baseZoom * (dist / gesture.baseDist));
      setView((current) => withZoom(current, pinched));
      return;
    }
    if (!zoomedIn) return;
    const dx = t1.clientX - gesture.lastX;
    const dy = t1.clientY - gesture.lastY;
    gesture.lastX = t1.clientX;
    gesture.lastY = t1.clientY;
    // Without this the drag reaches the feed's snap scroller and turns the page
    // instead of moving the picture.
    evt.preventDefault();
    setView((current) => panBy(current, dx, dy));
  };

  const handleTouchEnd = (evt: ReactTouchEvent<HTMLElement>) => {
    if (evt.touches.length === 0) gestureRef.current = null;
  };

  /** Zoom value at which one image pixel covers one device pixel. */
  const originalZoom = fitScale > 0 ? 1 / fitScale : 1;
  const imageStyle: CSSProperties = {
    transform: `scale(${zoom}) translate(${view.translateX}px, ${view.translateY}px)`,
    transformOrigin: 'center center',
    // Past its own resolution, smoothing invents detail that is not in the
    // file. Anyone zoomed in that far is inspecting pixels.
    imageRendering: zoom > originalZoom + 0.01 ? 'pixelated' : undefined,
  };
  const percent = `${Math.round(zoom * fitScale * 100)}%`;
  let zoomLabel = 'Zoom to this image’s own size';
  if (zoomedIn) zoomLabel = `${percent}, fit the image to the screen`;
  else if (Math.abs(zoom - originalZoom) < 0.01) zoomLabel = 'Zoom into this image';

  return {
    zoomedIn,
    percent,
    zoomLabel,
    mediaRef,
    imageStyle,
    hitMedia,
    toggleZoom,
    reset,
    resetFit,
    handleImageLoad,
    /** Spread on the surface over the stage. */
    stageHandlers: {
      ref: setSurface,
      onDoubleClick: handleDoubleClick,
      onMouseDown: handleMouseDown,
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      onTouchCancel: handleTouchEnd,
      style: {
        // Once the picture is bigger than the stage the browser's own pinch
        // zoom and the feed's snap scrolling would both fire underneath.
        touchAction: zoomedIn ? 'none' : undefined,
        cursor: zoomedIn ? 'grab' : undefined,
      } as CSSProperties,
    },
  };
};
