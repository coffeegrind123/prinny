import { describe, expect, it } from 'vitest';
import { stepAutocompleteIndex } from './useAutocompleteNavigation';

describe('stepAutocompleteIndex', () => {
  it('moves one suggestion down or up', () => {
    expect(stepAutocompleteIndex(0, 5, 1)).toBe(1);
    expect(stepAutocompleteIndex(3, 5, -1)).toBe(2);
  });

  it('wraps at both ends', () => {
    expect(stepAutocompleteIndex(4, 5, 1)).toBe(0);
    expect(stepAutocompleteIndex(0, 5, -1)).toBe(4);
  });

  it('stays on the only suggestion', () => {
    expect(stepAutocompleteIndex(0, 1, 1)).toBe(0);
    expect(stepAutocompleteIndex(0, 1, -1)).toBe(0);
  });

  it('has nowhere to go without suggestions', () => {
    expect(stepAutocompleteIndex(0, 0, 1)).toBe(0);
  });
});
