import {
  CSSProperties,
  MouseEventHandler,
  ReactEventHandler,
  TouchEvent as ReactTouchEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  WheelEvent as ReactWheelEvent,
} from 'react';

/** The wheel and pinch bounds, and what the Zoom button jumps to with no more detail to show. */
const ZOOM_MIN = 1;
const ZOOM_MAX = 8;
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

const clampZoom = (zoom: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

/**
 * Zoom and pan of the picture on a viewer's stage. Every gesture lands on one surface laid over
 * the stage (`stageHandlers`) and is told apart by where it fell, on the picture or beside it.
 *
 * `enabled` is off for a video and for a spoiler still covered.
 */
export const useStageZoom = (enabled: boolean) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ translateX: 0, translateY: 0 });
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

  // Zooming back out re-centres. A picture that fits the stage has nowhere to
  // be panned to, and leaving an old offset applied would show it off-centre.
  useEffect(() => {
    if (!zoomedIn) setPan({ translateX: 0, translateY: 0 });
  }, [zoomedIn]);

  /** Whether a point is on the media itself rather than beside it. */
  const hitMedia = (clientX: number, clientY: number): boolean => {
    const rect = mediaRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return false;
    return (
      clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
    );
  };

  const toggleZoom = useCallback(() => {
    setZoom((current) => {
      if (current !== 1) return 1;
      const original = fitScale > 0 ? 1 / fitScale : 1;
      return original > WORTH_ORIGINAL ? Math.min(ZOOM_MAX, original) : ZOOM_SNAP;
    });
  }, [fitScale]);

  const reset = useCallback(() => setZoom(1), []);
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
      setPan((current) => ({
        translateX: current.translateX + moveEvt.movementX / zoomRef.current,
        translateY: current.translateY + moveEvt.movementY / zoomRef.current,
      }));
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  // Ctrl/⌘ + wheel zooms, the way it does in every other picture surface. A
  // bare wheel is left alone: in the feed it moves between attachments.
  const handleWheel = (evt: ReactWheelEvent<HTMLElement>) => {
    if (!enabled || (!evt.ctrlKey && !evt.metaKey)) return;
    evt.preventDefault();
    const factor = Math.exp(-evt.deltaY / 300);
    setZoom((current) => clampZoom(current * factor));
  };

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
      setZoom(clampZoom(gesture.baseZoom * (dist / gesture.baseDist)));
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
    setPan((current) => ({
      translateX: current.translateX + dx / zoom,
      translateY: current.translateY + dy / zoom,
    }));
  };

  const handleTouchEnd = (evt: ReactTouchEvent<HTMLElement>) => {
    if (evt.touches.length === 0) gestureRef.current = null;
  };

  /** Zoom value at which one image pixel covers one device pixel. */
  const originalZoom = fitScale > 0 ? 1 / fitScale : 1;
  const imageStyle: CSSProperties = {
    transform: `scale(${zoom}) translate(${pan.translateX}px, ${pan.translateY}px)`,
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
      onDoubleClick: handleDoubleClick,
      onWheel: handleWheel,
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
