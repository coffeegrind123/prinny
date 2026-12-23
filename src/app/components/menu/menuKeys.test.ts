import { describe, expect, it } from 'vitest';
import { menuKeyTarget } from './menuKeys';

const ROWS = ['Mark as Read', 'Invite', 'Copy Link', 'Room Settings', 'Report Room', 'Leave Room'];

describe('menu keys', () => {
  it('arrows go round, from no row too', () => {
    expect(menuKeyTarget('ArrowDown', ROWS, -1)).toBe(0);
    expect(menuKeyTarget('ArrowDown', ROWS, 5)).toBe(0);
    expect(menuKeyTarget('ArrowUp', ROWS, 0)).toBe(5);
    expect(menuKeyTarget('ArrowUp', ROWS, -1)).toBe(5);
  });

  it('Home and End go to the ends', () => {
    expect(menuKeyTarget('Home', ROWS, 3)).toBe(0);
    expect(menuKeyTarget('End', ROWS, 3)).toBe(5);
  });

  it('a letter walks the rows that start with it', () => {
    expect(menuKeyTarget('r', ROWS, 0)).toBe(3);
    expect(menuKeyTarget('R', ROWS, 3)).toBe(4);
    expect(menuKeyTarget('r', ROWS, 4)).toBe(3);
    expect(menuKeyTarget('z', ROWS, 0)).toBeUndefined();
  });

  it('leaves every other key alone', () => {
    [' ', 'Enter', 'Tab', 'Escape', 'ArrowLeft'].forEach((key) =>
      expect(menuKeyTarget(key, ROWS, 0), key).toBeUndefined(),
    );
    expect(menuKeyTarget('ArrowDown', [], -1)).toBeUndefined();
  });
});
