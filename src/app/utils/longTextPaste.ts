/** Pasted text with more characters than this is attached as a file instead of inserted. */
export const LONG_PASTE_CHARACTERS = 4000;

const LONG_PASTE_FILE_NAME = 'message.txt';

// the editor reads CR LF and a lone CR as one line break, so they count and are saved as LF
const normalizeLineBreaks = (text: string): string => text.replace(/\r\n?/g, '\n');

// counts code points, so an emoji is one character; one is one or two UTF-16 units, so only
// lengths between the limit and twice it need counting, which keeps a huge paste cheap
const exceedsCharacters = (text: string, limit: number): boolean => {
  if (text.length <= limit) {
    return false;
  }
  if (text.length > 2 * limit) {
    return true;
  }
  return Array.from(text).length > limit;
};

/** Whether pasted text goes into the composer as a file instead of into the editor. */
export const isLongPaste = (text: string): boolean =>
  exceedsCharacters(normalizeLineBreaks(text), LONG_PASTE_CHARACTERS);

/** The file pasted text is attached as. */
export const longPasteFile = (text: string): File =>
  new File([normalizeLineBreaks(text)], LONG_PASTE_FILE_NAME, { type: 'text/plain' });
