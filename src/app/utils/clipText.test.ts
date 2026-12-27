import { describe, expect, it } from 'vitest';
import { clipText, EMBED_TEXT, QUOTE_TEXT } from './clipText';

const words = (length: number) =>
  'word '
    .repeat(Math.ceil(length / 5))
    .slice(0, length)
    .trim();

describe('clipText', () => {
  it('leaves a text within the limit whole', () => {
    expect(clipText(words(140), EMBED_TEXT)).toBeUndefined();
    expect(clipText('', EMBED_TEXT)).toBeUndefined();
  });

  it('leaves a text a little over the limit whole: hiding a few words is not worth a button', () => {
    expect(clipText(words(EMBED_TEXT.limit + EMBED_TEXT.slack), EMBED_TEXT)).toBeUndefined();
  });

  it('cuts a long text between two words, at the limit or just before it', () => {
    const text = words(400);
    const clipped = clipText(text, EMBED_TEXT);
    expect(clipped).toBeDefined();
    expect(clipped!.length).toBeLessThanOrEqual(140);
    expect(clipped!.length).toBeGreaterThan(130);
    expect(clipped!.endsWith('word')).toBe(true);
    expect(text.startsWith(clipped!)).toBe(true);
  });

  it('cuts a text without spaces, and never through an emoji', () => {
    const family = '👨‍👩‍👧‍👦';
    const clipped = clipText(family.repeat(60), EMBED_TEXT);
    expect(clipped).toBe(family.repeat(Math.floor(140 / family.length)));
    expect(clipText('あ'.repeat(300), EMBED_TEXT)).toBe('あ'.repeat(140));
  });

  it('does not throw away most of the text to spare one long link', () => {
    expect(clipText(`Look: https://example.com/${'a'.repeat(300)}`, EMBED_TEXT)).toHaveLength(140);
  });

  it('cuts a short text that is tall', () => {
    expect(clipText('a\n'.repeat(30), EMBED_TEXT)).toBe('a\n'.repeat(EMBED_TEXT.lines).trim());
    expect(clipText('a\n'.repeat(EMBED_TEXT.lines), EMBED_TEXT)).toBeUndefined();
  });

  it('leaves no punctuation for the ellipsis to follow', () => {
    expect(clipText(`${'word '.repeat(26)}end. ${words(200)}`, EMBED_TEXT)!.endsWith('.')).toBe(
      false,
    );
    expect(clipText(`One.\n\n${'a\n'.repeat(20)}`, { ...EMBED_TEXT, lines: 2 })).toBe('One');
  });

  it('cuts a quoted post sooner', () => {
    expect(clipText(words(130), QUOTE_TEXT)!.length).toBeLessThanOrEqual(QUOTE_TEXT.limit);
  });
});
