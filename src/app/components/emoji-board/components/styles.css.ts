import { style } from '@vanilla-extract/css';
import { toRem, color, config, DefaultReset, FocusOutline } from 'folds';

/** What appears on hover has to be there already where nothing hovers. */
const NO_HOVER = '(hover: none)';

/**
 * Layout
 */

export const Base = style({
  maxWidth: toRem(498),
  width: `calc(100vw - 2 * ${config.space.S400})`,
  height: toRem(440),
  backgroundColor: color.Surface.Container,
  color: color.Surface.OnContainer,
  border: `${config.borderWidth.B300} solid ${color.Surface.ContainerLine}`,
  borderRadius: config.radii.R400,
  boxShadow: config.shadow.E200,
  overflow: 'hidden',
});

export const Header = style({
  padding: config.space.S300,
  paddingBottom: 0,
});

/**
 * Sidebar
 */

export const Sidebar = style({
  width: toRem(54),
  backgroundColor: color.Surface.Container,
  color: color.Surface.OnContainer,
  position: 'relative',
});

export const SidebarContent = style({
  padding: `${config.space.S200} 0`,
});

export const SidebarStack = style({
  width: '100%',
  backgroundColor: color.Surface.Container,
});

export const SidebarDivider = style({
  width: toRem(18),
});

export const SidebarBtnImg = style({
  width: toRem(24),
  height: toRem(24),
  objectFit: 'contain',
});

/**
 * Preview
 */

export const Preview = style({
  padding: config.space.S200,
  margin: config.space.S300,
  marginTop: 0,
  minHeight: toRem(40),

  borderRadius: config.radii.R400,
  backgroundColor: color.SurfaceVariant.Container,
  color: color.SurfaceVariant.OnContainer,
});

export const PreviewEmoji = style([
  DefaultReset,
  {
    width: toRem(32),
    height: toRem(32),
    fontSize: toRem(32),
    lineHeight: toRem(32),
  },
]);
export const PreviewImg = style([
  DefaultReset,
  {
    width: toRem(32),
    height: toRem(32),
    objectFit: 'contain',
  },
]);

/**
 * Group
 */

export const EmojiGroupLabel = style({
  position: 'sticky',
  top: config.space.S200,
  zIndex: 1,

  margin: 'auto',
  padding: `${config.space.S100} ${config.space.S200}`,
  borderRadius: config.radii.Pill,
  backgroundColor: color.SurfaceVariant.Container,
  color: color.SurfaceVariant.OnContainer,
});

/**
 * With rows as the virtual unit, the space between two groups belongs to the
 * heading, which is the only row that ever sits at a group boundary.
 */
export const EmojiGroupLabelRow = style({
  padding: `${config.space.S300} ${config.space.S200} ${config.space.S200}`,
  // The pinned heading is drawn over the rows scrolling beneath it, so it needs
  // a ground of its own — the pill's own background does not cover the gap
  // around it.
  backgroundColor: color.Surface.Container,
});

// The heading as a collapse toggle (collapsibleEmojiGroups): full width, so the
// whole strip is the target, with the group's icon and a chevron.
export const EmojiGroupLabelButton = style([
  DefaultReset,
  FocusOutline,
  {
    display: 'flex',
    alignItems: 'center',
    gap: config.space.S100,
    width: '100%',
    padding: `${config.space.S100} ${config.space.S200}`,
    borderRadius: config.radii.R300,
    backgroundColor: color.SurfaceVariant.Container,
    color: color.SurfaceVariant.OnContainer,
    textAlign: 'left',
    cursor: 'pointer',
  },
]);

export const EmojiItemRow = style([
  DefaultReset,
  {
    padding: `0 ${config.space.S200}`,
  },
]);

/**
 * The one heading pinned to the top of the scroller.
 *
 * Every other row is absolutely positioned by the virtualizer; this one is left
 * in flow so `position: sticky` has a scrollport to stick to. Which row wears
 * it is decided per scroll position by the board's `rangeExtractor`, which also
 * keeps that row rendered after it has scrolled out of range.
 */
export const StickyRow = style({
  position: 'sticky',
  top: 0,
  zIndex: 2,
  width: '100%',
});

/**
 * Item
 */

export const EmojiItem = style([
  DefaultReset,
  FocusOutline,
  {
    width: toRem(48),
    height: toRem(48),
    fontSize: toRem(32),
    lineHeight: toRem(32),
    borderRadius: config.radii.R400,
    cursor: 'pointer',

    ':hover': {
      backgroundColor: color.Surface.ContainerHover,
    },
  },
]);

/**
 * The item the keyboard is on.
 *
 * Same look as `:hover`, deliberately: the mouse and the arrow keys move the
 * one selection, so whichever put it there, it reads as the same thing. The
 * real focus ring still draws on top when the button itself has focus.
 */
export const EmojiItemSelected = style({
  backgroundColor: color.Surface.ContainerHover,
});

export const StickerItem = style([
  EmojiItem,
  {
    width: toRem(112),
    height: toRem(112),
  },
]);

export const CustomEmojiImg = style([
  DefaultReset,
  {
    width: toRem(32),
    height: toRem(32),
    objectFit: 'contain',
  },
]);

export const StickerImg = style([
  DefaultReset,
  {
    width: toRem(96),
    height: toRem(96),
    objectFit: 'contain',
  },
]);

/**
 * GIF Picker
 */

export const GifPicker = style({
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  height: '100%',
  // Allow the picker to shrink below its content so the inner scroll area can
  // scroll instead of overflowing the fixed-height board.
  minHeight: 0,
});

/** The search field of a tab that has its own, where the Emoji tab has it. */
export const PickerToolbar = style({
  padding: `${config.space.S200} ${config.space.S300}`,
});

export const GifScrollWrap = style({
  minHeight: 0,
});

// Masonry-style grid using CSS columns. Two columns with 12px gaps match
// Discord's GIF picker layout within the 498px picker width.
export const GifGrid = style({
  columnCount: 2,
  columnGap: config.space.S300,
  padding: `0 ${config.space.S300} ${config.space.S100}`,
  width: '100%',
});

export const GifTile = style([
  DefaultReset,
  FocusOutline,
  {
    // Anchor the absolutely-positioned favourite star to each tile.
    position: 'relative',
    // Avoid a tile being split across columns.
    breakInside: 'avoid',
    display: 'block',
    width: '100%',
    marginBottom: config.space.S100,
    padding: 0,
    border: 'none',
    background: 'transparent',
    borderRadius: config.radii.R300,
    overflow: 'hidden',
    cursor: 'pointer',

    ':hover': {
      backgroundColor: color.Surface.ContainerHover,
    },
  },
]);

export const GifTileButton = style([
  DefaultReset,
  FocusOutline,
  { display: 'block', width: '100%', cursor: 'pointer' },
]);

export const GifTileImg = style([
  DefaultReset,
  {
    display: 'block',
    width: '100%',
    height: 'auto',
    objectFit: 'contain',
  },
]);

export const GifStatus = style({
  padding: `${config.space.S500} ${config.space.S400}`,
});

/**
 * GIF Categories
 */

export const GifCategories = style({
  display: 'flex',
  alignItems: 'center',
  gap: config.space.S100,
  padding: `0 ${config.space.S300} ${config.space.S200}`,
  flexShrink: 0,
  overflowX: 'auto',
  scrollbarWidth: 'none',
  '::-webkit-scrollbar': {
    display: 'none',
  },
});

export const GifCategoryTab = style([
  DefaultReset,
  FocusOutline,
  {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    gap: config.space.S100,
    padding: `${config.space.S100} ${config.space.S200}`,
    borderRadius: config.radii.Pill,
    border: `${config.borderWidth.B300} solid ${color.Surface.ContainerLine}`,
    backgroundColor: color.SurfaceVariant.Container,
    color: color.SurfaceVariant.OnContainer,
    cursor: 'pointer',
    fontSize: toRem(13),
    whiteSpace: 'nowrap',

    ':hover': {
      backgroundColor: color.Surface.ContainerHover,
    },
  },
]);

export const GifCategoryTabActive = style({
  backgroundColor: color.Primary.Container,
  color: color.Primary.OnContainer,
  borderColor: color.Primary.ContainerLine,
});

/**
 * GIF Favorite button
 */

export const GifFavBtn = style([
  DefaultReset,
  FocusOutline,
  {
    position: 'absolute',
    top: config.space.S100,
    left: config.space.S100,
    zIndex: 2,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: toRem(24),
    height: toRem(24),
    padding: 0,
    border: 'none',
    borderRadius: config.radii.Pill,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    color: color.Secondary.OnContainer,
    cursor: 'pointer',
    opacity: 0,
    transition: 'opacity 150ms ease',

    selectors: {
      '&:hover': {
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
      },
      '&:focus-visible': {
        opacity: 1,
      },
    },
    '@media': { [NO_HOVER]: { opacity: 1 } },
  },
]);

export const GifFavBtnVisible = style({
  opacity: 1,
});

export const GifFavBtnActive = style({
  opacity: 1,
  color: color.Primary.OnContainer,
  backgroundColor: 'rgba(0, 0, 0, 0.55)',
});

/**
 * Mashup Picker
 */

export const MashupPicker = style({
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  height: '100%',
  // Same reason as the GIF picker: let the inner scroll area own the overflow
  // instead of pushing past the board's fixed height.
  minHeight: 0,
});

export const MashupSubject = style({
  fontSize: toRem(22),
  lineHeight: toRem(24),
});

export const MashupScrollWrap = style({
  minHeight: 0,
});

/** Holds the picture's button and, over its corner, the one that keeps it. */
export const MashupTile = style({ position: 'relative' });

export const MashupItem = style([
  EmojiItem,
  { display: 'flex', alignItems: 'center', justifyContent: 'center' },
]);

export const MashupImg = style([
  DefaultReset,
  {
    width: toRem(36),
    height: toRem(36),
    objectFit: 'contain',
  },
]);
export const MashupImgLoading = style({
  borderRadius: '50%',
  // Of the text's colour: the board's own surface differs between the designs.
  backgroundColor: 'color-mix(in srgb, currentColor 10%, transparent)',
});

// A mashup is only uploaded when it is picked, so the wait is real the first
// time and invisible after. Dimming the tile in place says which one is
// working without moving anything.
export const MashupItemBusy = style({
  opacity: 0.4,
  cursor: 'progress',
});

export const MashupPinBtn = style([
  DefaultReset,
  FocusOutline,
  {
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 2,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: toRem(18),
    height: toRem(18),
    padding: 0,
    border: 'none',
    borderRadius: config.radii.Pill,
    backgroundColor: color.Surface.Container,
    color: color.Surface.OnContainer,
    cursor: 'pointer',
    opacity: 0,

    selectors: {
      [`${MashupTile}:hover &, &:focus-visible`]: {
        opacity: 1,
      },
    },
    '@media': { [NO_HOVER]: { opacity: 1 } },
  },
]);

export const MashupPinBtnActive = style({
  opacity: 1,
  backgroundColor: color.Primary.Container,
  color: color.Primary.OnContainer,
});

export const MashupStatus = style({
  padding: `${config.space.S500} ${config.space.S400}`,
});
