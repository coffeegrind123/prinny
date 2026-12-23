import { globalStyle, style } from '@vanilla-extract/css';
import { recipe, RecipeVariants } from '@vanilla-extract/recipes';
import { DefaultReset, color, config, toRem } from 'folds';
import { MOBILE_BREAKPOINT } from '../../styles/breakpoints';

/**
 * Hooks for the design layer (app/design/prinny), which raises the page as a
 * sheet.
 */
export const PageRoot = style({});

export const Page = style({
  '@media': {
    [`screen and (max-width: ${MOBILE_BREAKPOINT}px)`]: {
      // On a phone the list stays mounted behind every page below it, for the
      // swipe-back transition (MobileFriendlyPageNav, an absolute layer at
      // z-index 0). A page without a layer of its own is painted under it.
      position: 'relative',
      zIndex: 1,
    },
  },
});

/**
 * A page's name, repeated in its phone header for the pages that show it in a
 * hero below. Only the Prinny design shows it there.
 */
export const PageHeaderTitle = style({ display: 'none' });

export const PageNav = recipe({
  variants: {
    size: {
      '400': {
        width: toRem(256),
      },
      '300': {
        width: toRem(222),
      },
    },
  },
  defaultVariants: {
    size: '400',
  },
});
export type PageNavVariants = RecipeVariants<typeof PageNav>;

export const PageNavHeader = recipe({
  base: {
    padding: `0 ${config.space.S200} 0 ${config.space.S300}`,
    flexShrink: 0,
    selectors: {
      // Collapsed rail: the title has nowhere to go, but the header's controls
      // (the overflow menu, the search button) still do — so the text goes and
      // the buttons centre. The text half is a `globalStyle` below, because
      // vanilla-extract only allows `&` as a selector's target.
      '[data-nav-collapsed] &': {
        paddingLeft: config.space.S100,
        paddingRight: config.space.S100,
        justifyContent: 'center',
      },
      'button&': {
        cursor: 'pointer',
      },
      'button&[aria-pressed=true]': {
        backgroundColor: color.Background.ContainerActive,
      },
      'button&:hover, button&:focus-visible': {
        backgroundColor: color.Background.ContainerHover,
      },
      'button&:active': {
        backgroundColor: color.Background.ContainerActive,
      },
    },
  },

  variants: {
    outlined: {
      true: {
        borderBottomWidth: 1,
      },
    },
  },
  defaultVariants: {
    outlined: true,
  },
});
export type PageNavHeaderVariants = RecipeVariants<typeof PageNavHeader>;

/**
 * The nav title on a collapsed rail. `Text` renders as a `<p>`, so one rule
 * covers every page's header without threading a prop through all three.
 */
globalStyle('[data-nav-collapsed] header p', {
  display: 'none',
});

export const PageNavContent = style({
  minHeight: '100%',
  padding: config.space.S200,
  paddingRight: 0,
  paddingBottom: config.space.S700,
});

export const PageHeader = recipe({
  base: {
    paddingLeft: config.space.S400,
    paddingRight: config.space.S200,
  },
  variants: {
    balance: {
      true: {
        paddingLeft: config.space.S200,
      },
    },
    outlined: {
      true: {
        borderBottomWidth: config.borderWidth.B300,
      },
    },
  },
  defaultVariants: {
    outlined: true,
  },
});
export type PageHeaderVariants = RecipeVariants<typeof PageHeader>;

export const PageContent = style([
  DefaultReset,
  {
    paddingTop: config.space.S400,
    paddingLeft: config.space.S400,
    paddingRight: 0,
    paddingBottom: toRem(100),
  },
]);

export const PageHeroEmpty = style([
  DefaultReset,
  {
    padding: config.space.S400,
    borderRadius: config.radii.R400,
    minHeight: toRem(450),
  },
]);

export const PageHeroSection = style([
  DefaultReset,
  {
    padding: '40px 0',
    maxWidth: toRem(466),
    width: '100%',
    margin: 'auto',
  },
]);

export const PageContentCenter = style([
  DefaultReset,
  {
    maxWidth: toRem(964),
    width: '100%',
    margin: 'auto',
  },
]);

// Only a landmark: the columns lay out as if it were not there.
export const Main = style({ display: 'contents' });
