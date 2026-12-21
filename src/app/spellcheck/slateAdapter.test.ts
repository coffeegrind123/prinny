import { describe, expect, it } from 'vitest';
import { Descendant, Editor, Node, Transforms, createEditor } from 'slate';
import { withHistory } from 'slate-history';
import { BlockType } from '../components/editor/types';
import { readSlateLines, replaceInSlate, slateRangeAt } from './slateAdapter';
import { MASK } from './text';

const makeEditor = (children: unknown[]): Editor => {
  const editor = withHistory(createEditor());
  editor.isInline = (el) => el.type === BlockType.Mention || el.type === BlockType.Link;
  editor.isVoid = (el) => el.type === BlockType.Mention;
  editor.children = children as Descendant[];
  return editor;
};

const mention = { type: BlockType.Mention, id: '@b:x', name: 'b', highlight: false };

describe('readSlateLines', () => {
  it('hides mentions and code, and reads through links and marks', () => {
    const editor = makeEditor([
      {
        type: BlockType.Paragraph,
        children: [
          { text: 'hi ' },
          { ...mention, children: [{ text: '' }] },
          { text: ' te' },
          { text: 'h', bold: true },
          { text: ' cd', code: true },
          { type: BlockType.Link, href: 'x', children: [{ text: 'lnik' }] },
          { text: '' },
        ],
      },
      {
        type: BlockType.CodeBlock,
        children: [{ type: BlockType.CodeLine, children: [{ text: 'vra' }] }],
      },
    ]);
    const lines = readSlateLines(editor);
    expect(lines.map((l) => l.text)).toEqual([
      `hi ${MASK} teh${MASK.repeat(3)}lnik`,
      MASK.repeat(3),
    ]);
  });
});

describe('replaceInSlate', () => {
  it('fixes a word split over two marks and undoes as one step', () => {
    const editor = makeEditor([
      { type: BlockType.Paragraph, children: [{ text: 'a te' }, { text: 'h b', bold: true }] },
    ]);
    Transforms.select(editor, { path: [0, 1], offset: 3 });
    const [line] = readSlateLines(editor);
    const at = slateRangeAt(line, 2, 5);
    expect(at).toBeDefined();
    replaceInSlate(editor, at!, 'the');
    expect(Node.string(editor)).toBe('a the b');
    const { anchor } = editor.selection!;
    expect(Editor.string(editor, { anchor: Editor.start(editor, []), focus: anchor })).toBe(
      'a the',
    );
    editor.undo();
    expect(Node.string(editor)).toBe('a teh b');
  });

  it('keeps the undo step apart from typing just before it', async () => {
    const editor = makeEditor([{ type: BlockType.Paragraph, children: [{ text: '' }] }]);
    Transforms.select(editor, { path: [0, 0], offset: 0 });
    editor.insertText('teh');
    await Promise.resolve();
    replaceInSlate(editor, slateRangeAt(readSlateLines(editor)[0], 0, 3)!, 'the');
    await Promise.resolve();
    editor.undo();
    expect(Node.string(editor)).toBe('teh');
  });
});
