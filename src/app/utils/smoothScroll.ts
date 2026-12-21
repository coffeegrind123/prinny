/** `scrollend` is missing on older WebKit; no smooth scroll lasts this long. */
const SMOOTH_SCROLL_MAX_MS = 1000;

const TAKEOVER_EVENTS = ['scrollend', 'wheel', 'touchstart', 'pointerdown'] as const;

const activeUntil = new WeakMap<Element, number>();

/**
 * Call before starting a smooth scroll on `el`.
 *
 * Any write to `scrollTop` ends a running smooth scroll where it stands, so
 * whoever corrects the position (`useScrollContentAnchor`) has to know one is
 * under way.
 */
export const markSmoothScroll = (el: Element): void => {
  activeUntil.set(el, performance.now() + SMOOTH_SCROLL_MAX_MS);
  const clear = () => {
    activeUntil.delete(el);
    TAKEOVER_EVENTS.forEach((type) => el.removeEventListener(type, clear));
  };
  TAKEOVER_EVENTS.forEach((type) => el.addEventListener(type, clear, { passive: true }));
};

export const isSmoothScrolling = (el: Element): boolean =>
  performance.now() < (activeUntil.get(el) ?? 0);
