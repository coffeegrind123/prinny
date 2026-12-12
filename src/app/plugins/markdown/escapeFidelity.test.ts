import { describe, expect, it } from 'vitest';
import { Node } from 'slate';
import { parseInlineMD, parseInlineMDDiscord } from '.';
import { escapeMarkdownBlockSequences, unescapeMarkdownBlockSequences } from './utils';
import { htmlToEditorInput } from '../../components/editor/input';

const same = (t: string) => t;

describe('block escaping', () => {
  it.each(['# heading', '\\# not a heading', '\\\\# x', '> quote', '- item', '1. item'])(
    'is undone by unescaping: %s',
    (text) => {
      expect(unescapeMarkdownBlockSequences(escapeMarkdownBlockSequences(text, same), same)).toBe(
        text,
      );
    },
  );
});

describe.each([
  ['default', parseInlineMD],
  ['discord', parseInlineMDDiscord],
])('%s italic around bold', (_name, parse) => {
  it('keeps the bold inside the italic', () => {
    expect(parse('*a **b** c*')).toBe('<i data-md="*">a <strong data-md="**">b</strong> c</i>');
  });
});

describe('editing a message sent in paragraphs', () => {
  it('escapes block-looking text at the start of a paragraph, so it is sent back unchanged', () => {
    // A sent message whose text starts with "# " as plain text, not a heading.
    const [first] = htmlToEditorInput('<p># not a heading</p>', true);
    expect(Node.string(first)).toBe('\\# not a heading');
  });
});
