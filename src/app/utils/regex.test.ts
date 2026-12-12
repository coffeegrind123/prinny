import { describe, expect, it } from 'vitest';
import { HTTP_URL_PATTERN } from './regex';

const links = (text: string) =>
  [...text.matchAll(new RegExp(HTTP_URL_PATTERN, 'g'))].map((m) => m[0]);

describe('HTTP_URL_PATTERN', () => {
  it.each([
    ["'https://a.org/x'", 'https://a.org/x'],
    ['"https://a.org/x"', 'https://a.org/x'],
    ["https://a.org'/", 'https://a.org'],
    ['"https://a.org/x".', 'https://a.org/x'],
    ['(see https://a.org/x).', 'https://a.org/x'],
    ['https://a.org/x, then', 'https://a.org/x'],
  ])('leaves quotes and punctuation around %s out of the link', (text, url) => {
    expect(links(text)).toEqual([url]);
  });

  it('keeps an apostrophe inside a link', () => {
    expect(links("https://en.wikipedia.org/wiki/Conan_O'Brien is")).toEqual([
      "https://en.wikipedia.org/wiki/Conan_O'Brien",
    ]);
  });
});
