import { Box, as, toRem } from 'folds';
import * as css from './TypingIndicator.css';
import { useWindowFocused } from '../../hooks/useWindowFocused';

export type TypingIndicatorProps = {
  size?: '300' | '400';
  disableAnimation?: boolean;
};

/**
 * Three dots that bounce while the window has focus. An endless animation makes the browser draw
 * every frame for as long as someone types, so an unfocused window shows them still.
 */
export const TypingIndicator = as<'div', TypingIndicatorProps>(
  ({ size, disableAnimation, style, ...props }, ref) => {
    const animated = useWindowFocused() && !disableAnimation;
    return (
      <Box
        as="span"
        alignItems="Center"
        shrink="No"
        style={{ gap: toRem(size === '300' ? 1 : 2), ...style }}
        {...props}
        ref={ref}
      >
        <span className={css.TypingDot({ size, index: '0', animated })} />
        <span className={css.TypingDot({ size, index: '1', animated })} />
        <span className={css.TypingDot({ size, index: '2', animated })} />
      </Box>
    );
  },
);
