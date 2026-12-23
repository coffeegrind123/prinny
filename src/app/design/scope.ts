import { MOBILE_BREAKPOINT } from '../styles/breakpoints';

/**
 * The design layer: which design the UI is drawn in. Orthogonal to the colour
 * theme (`useTheme`): both designs keep the picked theme, and Prinny derives
 * its surfaces from that theme's palette (`prinny/palette.ts`).
 *
 * Prinny's rules are scoped under a body class rather than swapped in as a
 * second set of components, so Classic is the unmodified stylesheet and
 * switching is one class change, with no remount.
 *
 *   body.prinny-next                        every Prinny rule
 *   body.prinny-next.prinny-next-<theme id> that theme's colours
 */
export enum Design {
  /**
   * The value is also what every settings blob saved before 23.12.2026 holds,
   * back when it meant the look now called Classic. Reusing it is what moves
   * everyone to the new design once; Classic is a value only a choice made
   * since then can store.
   */
  Prinny = 'prinny',
  Classic = 'classic',
}

export const PRINNY_CLASS = 'prinny-next';

/**
 * Selector prefix for Prinny rules (`${PRINNY} ${SomeClass}`). Qualified with
 * `body` so a rule outranks the folds rule it overrides even when that rule
 * stacks two classes (a recipe base plus a variant), whatever order the
 * stylesheets load in.
 */
export const PRINNY = `body.${PRINNY_CLASS}`;

/** Phones, matching ScreenSize.Mobile and the rule in index.css. */
export const MOBILE_MEDIA = `screen and (max-width: ${MOBILE_BREAKPOINT}px)`;

export const isDesign = (value: unknown): value is Design =>
  value === Design.Prinny || value === Design.Classic;

/** Body class that carries a theme's colours in the Prinny design. */
export const prinnyThemeClass = (themeId: string): string => `${PRINNY_CLASS}-${themeId}`;

/**
 * The design a stored value means. Anything this build does not know (the
 * retired Liquid design, a value from a newer build) is the default.
 */
export const resolveDesign = (stored: unknown): Design =>
  isDesign(stored) ? stored : Design.Prinny;

/** Body classes for a design under a theme. */
export const designClassNames = (design: Design, themeId: string): string[] =>
  design === Design.Prinny ? [PRINNY_CLASS, prinnyThemeClass(themeId)] : [];
