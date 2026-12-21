import { Caret, FieldAdapter } from './field';

/*
 * The text inside a <textarea> cannot be highlighted: it is not in the DOM. So
 * an invisible copy with the same metrics lies on top of it, and the
 * underlines are drawn on the copy.
 */

const COPIED_STYLES = [
  'direction',
  'font-family',
  'font-feature-settings',
  'font-kerning',
  'font-size',
  'font-stretch',
  'font-style',
  'font-variant',
  'font-weight',
  'letter-spacing',
  'line-height',
  'overflow-wrap',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'tab-size',
  'text-align',
  'text-indent',
  'text-transform',
  'white-space',
  'word-break',
  'word-spacing',
];

export const alignMirror = (textArea: HTMLTextAreaElement, mirror: HTMLElement): void => {
  const computed = getComputedStyle(textArea);
  COPIED_STYLES.forEach((name) => {
    mirror.style.setProperty(name, computed.getPropertyValue(name));
  });
  // clientWidth leaves out the scrollbar, which narrows the lines.
  Object.assign(mirror.style, {
    left: `${textArea.offsetLeft + textArea.clientLeft}px`,
    top: `${textArea.offsetTop + textArea.clientTop}px`,
    width: `${textArea.clientWidth}px`,
    height: `${textArea.clientHeight}px`,
  });
  mirror.scrollTop = textArea.scrollTop;
};

const caretIn = (textArea: HTMLTextAreaElement): Caret | undefined => {
  if (textArea.selectionStart !== textArea.selectionEnd) return undefined;
  const before = textArea.value.slice(0, textArea.selectionStart).split('\n');
  return { line: before.length - 1, offset: before[before.length - 1].length };
};

export const createTextAreaAdapter = (
  textArea: HTMLTextAreaElement,
  mirror: HTMLElement,
): FieldAdapter => {
  let starts: number[] = [];
  return {
    read() {
      const { value } = textArea;
      const lines = value.split('\n');
      let next = 0;
      starts = lines.map((line) => {
        const start = next;
        next += line.length + 1;
        return start;
      });
      // The extra line break gives a trailing empty line its height.
      const copy = `${value}\n`;
      if (mirror.textContent !== copy) mirror.textContent = copy;
      alignMirror(textArea, mirror);
      return { lines, caret: caretIn(textArea) };
    },
    range(line, start, end) {
      const node = mirror.firstChild;
      if (!node) return undefined;
      const range = document.createRange();
      range.setStart(node, starts[line] + start);
      range.setEnd(node, starts[line] + end);
      return range;
    },
    replace(line, start, end, text) {
      textArea.focus({ preventScroll: true });
      textArea.setSelectionRange(starts[line] + start, starts[line] + end);
      // Deprecated, but the only edit that lands in the browser's undo history
      // and raises the input event React listens for.
      document.execCommand(text ? 'insertText' : 'delete', false, text);
    },
  };
};
