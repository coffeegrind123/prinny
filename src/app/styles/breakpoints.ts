/**
 * Window widths where the layout changes. Apart from any React code, because
 * `.css.ts` files run at build time and cannot import `hooks/useScreenSize`.
 * `index.css` repeats MOBILE_BREAKPOINT as a literal.
 */
export const TABLET_BREAKPOINT = 1124;
export const MOBILE_BREAKPOINT = 750;
