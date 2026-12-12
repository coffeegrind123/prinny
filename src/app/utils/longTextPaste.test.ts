import { describe, expect, it } from 'vitest';
import { LONG_PASTE_CHARACTERS, isLongPaste, longPasteFile } from './longTextPaste';

describe('isLongPaste', () => {
  it('inserts text up to the limit and attaches text past it', () => {
    expect(isLongPaste('a'.repeat(LONG_PASTE_CHARACTERS))).toBe(false);
    expect(isLongPaste('a'.repeat(LONG_PASTE_CHARACTERS + 1))).toBe(true);
    expect(isLongPaste('')).toBe(false);
  });

  it('counts an emoji as one character', () => {
    // two UTF-16 units each
    expect(isLongPaste('😀'.repeat(LONG_PASTE_CHARACTERS))).toBe(false);
    expect(isLongPaste('😀'.repeat(LONG_PASTE_CHARACTERS + 1))).toBe(true);
    expect(isLongPaste(`${'😀'.repeat(LONG_PASTE_CHARACTERS - 1)}ab`)).toBe(true);
  });

  it('counts a Windows or classic Mac line break as one character', () => {
    const lines = LONG_PASTE_CHARACTERS / 2;
    expect(isLongPaste('a\r\n'.repeat(lines))).toBe(false);
    expect(isLongPaste('a\r'.repeat(lines))).toBe(false);
    expect(isLongPaste(`${'a\r\n'.repeat(lines)}b`)).toBe(true);
  });

  it('decides a paste of megabytes at once', () => {
    expect(isLongPaste('a'.repeat(16 * 1024 * 1024))).toBe(true);
  });
});

describe('longPasteFile', () => {
  it('is a plain text file named message.txt holding the text', async () => {
    const text = `résumé 😀 <b>"quoted"</b>\n${'x'.repeat(LONG_PASTE_CHARACTERS)}`;
    const file = longPasteFile(text);
    expect(file.name).toBe('message.txt');
    expect(file.type).toBe('text/plain');
    expect(await file.text()).toBe(text);
  });

  it('saves every line break as LF', async () => {
    expect(await longPasteFile('one\r\ntwo\rthree\nfour').text()).toBe('one\ntwo\nthree\nfour');
  });
});
