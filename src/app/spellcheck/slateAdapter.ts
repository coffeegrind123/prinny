import {
  Descendant,
  Editor,
  Element,
  Path,
  Point,
  Range as SlateRange,
  Text,
  Transforms,
} from 'slate';
import { HistoryEditor } from 'slate-history';
import { ReactEditor } from 'slate-react';
import { BlockType } from '../components/editor/types';
import { Caret, FieldAdapter } from './field';
import { MASK } from './text';

/** A stretch of a line that is one slate text node. */
type Segment = { start: number; length: number; path: Path };

export type SlateLine = { text: string; segments: Segment[] };

/** The message by block, with code and inline objects (mentions, emotes) hidden. */
export const readSlateLines = (editor: Editor): SlateLine[] => {
  const lines: SlateLine[] = [];

  const collect = (line: SlateLine, children: Descendant[], path: Path) => {
    children.forEach((child, i) => {
      const childPath = [...path, i];
      if (Text.isText(child)) {
        line.segments.push({ start: line.text.length, length: child.text.length, path: childPath });
        line.text += child.code ? MASK.repeat(child.text.length) : child.text;
      } else if (Editor.isVoid(editor, child)) {
        line.text += MASK;
      } else {
        collect(line, child.children, childPath);
      }
    });
  };

  const blocks = Editor.nodes(editor, {
    at: [],
    match: (node) =>
      Element.isElement(node) && Editor.isBlock(editor, node) && Editor.hasInlines(editor, node),
  });
  for (const [node, path] of blocks) {
    if (Element.isElement(node)) {
      const line: SlateLine = { text: '', segments: [] };
      collect(line, node.children, path);
      if (node.type === BlockType.CodeLine) line.text = MASK.repeat(line.text.length);
      lines.push(line);
    }
  }
  return lines;
};

const pointAt = (line: SlateLine, offset: number, isEnd: boolean): Point | undefined => {
  // At a border between two nodes, a range starts in the later one and ends in
  // the earlier one, so that it holds nothing but its own text.
  const segment = line.segments.find(({ start, length }) =>
    isEnd ? offset > start && offset <= start + length : offset >= start && offset < start + length,
  );
  return segment && { path: segment.path, offset: offset - segment.start };
};

export const slateRangeAt = (
  line: SlateLine,
  start: number,
  end: number,
): SlateRange | undefined => {
  const anchor = pointAt(line, start, false);
  const focus = pointAt(line, end, true);
  return anchor && focus && { anchor, focus };
};

const caretIn = (lines: SlateLine[], selection: Editor['selection']): Caret | undefined => {
  if (!selection || !SlateRange.isCollapsed(selection)) return undefined;
  const { path, offset } = selection.anchor;
  for (let line = 0; line < lines.length; line += 1) {
    const segment = lines[line].segments.find((s) => Path.equals(s.path, path));
    if (segment) return { line, offset: segment.start + offset };
  }
  return undefined;
};

export const replaceInSlate = (editor: Editor, at: SlateRange, text: string): void => {
  // Its own undo step, separate from the typing before it.
  HistoryEditor.withNewBatch(editor, () => {
    if (text) {
      Transforms.insertText(editor, text, { at });
    } else {
      Transforms.delete(editor, { at });
    }
  });
};

export const createSlateAdapter = (editor: Editor): FieldAdapter => {
  let lines: SlateLine[] = [];
  return {
    read() {
      lines = readSlateLines(editor);
      return { lines: lines.map((line) => line.text), caret: caretIn(lines, editor.selection) };
    },
    range(line, start, end) {
      const at = slateRangeAt(lines[line], start, end);
      if (!at) return undefined;
      try {
        const range = ReactEditor.toDOMRange(editor, at);
        // During an Android composition the DOM runs ahead of the model.
        const matches =
          range.toString().replace(/\uFEFF/g, '') === lines[line].text.slice(start, end);
        return matches ? range : undefined;
      } catch {
        return undefined;
      }
    },
    replace(line, start, end, text) {
      const at = slateRangeAt(lines[line], start, end);
      if (at) replaceInSlate(editor, at, text);
    },
  };
};
