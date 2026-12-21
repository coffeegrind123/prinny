import { style } from '@vanilla-extract/css';

export const Container = style({
  position: 'relative',
  display: 'flex',
  flexGrow: 1,
  minWidth: 0,
  width: '100%',
});

export const Mirror = style({
  position: 'absolute',
  boxSizing: 'border-box',
  margin: 0,
  overflow: 'hidden',
  color: 'transparent',
  pointerEvents: 'none',
  userSelect: 'none',
});
