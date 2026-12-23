import { globalStyle, style } from '@vanilla-extract/css';
import { color, config } from 'folds';

/** Read out, not seen. */
export const ScreenReaderOnly = style({
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
});

// folds draws a focus ring on its own controls; rows, links and bare buttons had none. A ring
// inside the edge is not clipped by the scroller around it.
globalStyle(
  'a:focus-visible, button:focus-visible, [role=button]:focus-visible, [role=separator]:focus-visible, summary:focus-visible, [data-message-id]:focus-visible',
  {
    outline: `${config.borderWidth.B600} solid ${color.Primary.Main}`,
    outlineOffset: `calc(${config.borderWidth.B600} * -1)`,
  },
);

// High contrast mode drops the fills that mark what is selected.
globalStyle(
  '[aria-selected=true], [data-selected=true], [aria-pressed=true], [aria-checked=true], [aria-current=page], [aria-current=true]',
  {
    '@media': {
      '(forced-colors: active)': { outline: '2px solid Highlight', outlineOffset: '-2px' },
    },
  },
);
