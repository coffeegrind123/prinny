import { describe, expect, it } from 'vitest';
import { FALLBACK_ROOMS_LIMIT, MAX_ROOMS_LIMIT, parseRoomsLimit } from './roomsLimit';

describe('parseRoomsLimit', () => {
  it.each([undefined, '', 'abc', '12abc', '-5', '0', '1.5', ' '])('falls back for %j', (param) => {
    expect(parseRoomsLimit(param)).toBe(FALLBACK_ROOMS_LIMIT);
  });

  it('caps a crafted huge limit', () => {
    expect(parseRoomsLimit('1000000')).toBe(MAX_ROOMS_LIMIT);
  });

  it('accepts a whole number in range', () => {
    expect(parseRoomsLimit('50')).toBe(50);
    expect(parseRoomsLimit('1')).toBe(1);
  });
});
