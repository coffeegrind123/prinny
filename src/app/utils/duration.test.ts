import { describe, expect, it } from 'vitest';
import { secondsToMinutesAndSeconds } from './common';
import { minuteDifference } from './time';

describe('secondsToMinutesAndSeconds', () => {
  it('carries a rounded-up 60 into the minutes', () => {
    expect(secondsToMinutesAndSeconds(59.7)).toBe('1:00');
    expect(secondsToMinutesAndSeconds(119.6)).toBe('2:00');
  });

  it('formats whole values', () => {
    expect(secondsToMinutesAndSeconds(0)).toBe('0:00');
    expect(secondsToMinutesAndSeconds(65)).toBe('1:05');
  });
});

describe('minuteDifference', () => {
  it('keeps fractions, so a 2.4 minute gap is not under 2', () => {
    expect(minuteDifference(0, 144_000)).toBeCloseTo(2.4);
    expect(minuteDifference(144_000, 0)).toBeCloseTo(2.4);
  });
});
