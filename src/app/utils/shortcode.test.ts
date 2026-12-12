import { describe, expect, it } from 'vitest';
import { shortcodeLabel } from './shortcode';

describe('shortcodeLabel', () => {
  it('wraps a bare shortcode in colons', () => {
    expect(shortcodeLabel('cat_wave')).toBe(':cat_wave:');
  });

  it('does not double the colons Element already puts in the title', () => {
    expect(shortcodeLabel(':cat_wave:')).toBe(':cat_wave:');
  });

  it('names an emoji it knows nothing about', () => {
    expect(shortcodeLabel(undefined)).toBe(':unknown:');
    expect(shortcodeLabel('')).toBe(':unknown:');
    expect(shortcodeLabel('::')).toBe(':unknown:');
  });
});
