export type CallEmbedPlacement = { top: number; left: number; width: number; height: number };

type PlacementSource = Pick<
  HTMLElement,
  'clientWidth' | 'clientHeight' | 'clientTop' | 'clientLeft' | 'getBoundingClientRect'
>;

/**
 * Where the call embed goes so it covers `container`, the call view's slot in
 * the room. The embed is `position: fixed`, so this is in viewport
 * coordinates. offsetTop/offsetLeft count from the nearest positioned
 * ancestor instead, and PageRoot is one (`position: relative`, for the mobile
 * swipe layers): with them, the call sat as far left as the icon rail is
 * wide, over the room list, on every screen that has the rail.
 */
export const callEmbedPlacement = (container: PlacementSource): CallEmbedPlacement => {
  const rect = container.getBoundingClientRect();
  return {
    top: rect.top + container.clientTop,
    left: rect.left + container.clientLeft,
    width: container.clientWidth,
    height: container.clientHeight,
  };
};
