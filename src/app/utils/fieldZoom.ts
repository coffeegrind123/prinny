/**
 * iOS Safari zooms the page into a text field smaller than 16px and stays zoomed in. A maximum
 * scale stops that, and iOS ignores it for pinch zoom. Every other browser obeys it for both, so
 * in index.html it took pinch zoom away from everyone on Android.
 */
export const preventFieldZoom = (): void => {
  // An iPad reports itself as a Mac, which has no touch screen.
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
  if (!isIOS) return;
  const viewport = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (viewport) viewport.content += ', maximum-scale=1.0';
};
