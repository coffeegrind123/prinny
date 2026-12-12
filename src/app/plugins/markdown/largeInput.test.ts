import { describe, expect, it } from 'vitest';
import { parseBlockMD, parseBlockMDDiscord, parseInlineMD, parseInlineMDDiscord } from '.';
import { unescapeMarkdownInlineSequences } from './utils';

// Another person's text (a profile biography) or a long paste has no limit on its marks. The
// parsers used to recurse once per match: 5,000 code spans overflowed the stack. (The inline rules
// rescan the rest of the text for every mark, so the inline counts stay modest.)
const COUNT = 30000;
const INLINE_COUNT = 8000;
const count = (text: string, part: string) => text.split(part).length - 1;

describe.each([
  ['default', parseBlockMD, parseInlineMD],
  ['discord', parseBlockMDDiscord, parseInlineMDDiscord],
])('%s markdown on a text with many marks', (_name, parseBlock, parseInline) => {
  it('parses inline marks one per word', () => {
    const html = parseInline('*a* '.repeat(INLINE_COUNT));
    expect(count(html, '<i data-md="*">a</i>')).toBe(INLINE_COUNT);
  });

  it('parses code spans one per word', () => {
    const html = parseInline('`a` '.repeat(INLINE_COUNT));
    expect(count(html, '<code data-md="`">a</code>')).toBe(INLINE_COUNT);
  });

  it('parses headings one per line', () => {
    const html = parseBlock('# h\n'.repeat(COUNT), parseInline);
    expect(count(html, '<h1 data-md="#">h</h1>')).toBe(COUNT);
  });

  it('parses list items one per line', () => {
    const html = parseBlock('- x\n'.repeat(COUNT));
    expect(count(html, '<li>')).toBe(COUNT);
  });

  it('parses alternating blocks', () => {
    const html = parseBlock('# h\n> q\n'.repeat(COUNT / 2), parseInline);
    expect(count(html, '<h1 data-md="#">h</h1>')).toBe(COUNT / 2);
  });
});

it('unescapes many escaped marks', () => {
  expect(unescapeMarkdownInlineSequences('\\_ '.repeat(COUNT))).toBe('_ '.repeat(COUNT));
});
