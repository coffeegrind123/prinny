import { describe, expect, it } from 'vitest';
import { pinnedEventIds } from './useRoomPinnedEvents';

describe('pinnedEventIds from a room that stores any shape', () => {
  it.each([
    ['a string', 'x'],
    ['an object', { a: 1 }],
    ['a number', 7],
    ['nothing', undefined],
  ])('is no pins for %s', (_name, pinned) => {
    expect(pinnedEventIds({ pinned })).toEqual([]);
  });

  it('keeps only the string ids of an array', () => {
    expect(pinnedEventIds({ pinned: ['$a', 1, null, {}, '$b'] })).toEqual(['$a', '$b']);
  });

  it('is no pins without content', () => {
    expect(pinnedEventIds(undefined)).toEqual([]);
  });
});
