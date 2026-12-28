import { describe, expect, it } from 'vitest';
import { isTileContent, nameMediaRuns, splitMediaRuns } from './mediaRuns';

const image = { msgtype: 'm.image', body: 'a.jpg', url: 'mxc://hs/a' };

describe('isTileContent', () => {
  it.each([
    ['a picture', image],
    ['a picture whose filename repeats its body', { ...image, filename: 'a.jpg' }],
    ['an encrypted picture', { msgtype: 'm.image', body: 'a.jpg', file: { url: 'mxc://hs/a' } }],
    ['a video', { ...image, msgtype: 'm.video', info: { mimetype: 'video/mp4' } }],
  ])('takes %s', (_, content) => {
    expect(isTileContent(content)).toBe(true);
  });

  it.each([
    ['a captioned picture', { ...image, body: 'look at this', filename: 'a.jpg' }],
    ['text', { msgtype: 'm.text', body: 'hi' }],
    ['a file', { ...image, msgtype: 'm.file' }],
    ['a picture without a url', { msgtype: 'm.image', body: 'a.jpg' }],
    ['a video shown as a file', { ...image, msgtype: 'm.video' }],
    ['a redacted message', {}],
  ])('leaves out %s', (_, content) => {
    expect(isTileContent(content)).toBe(false);
  });
});

describe('splitMediaRuns', () => {
  // Upper case is a tile; "|" before it means it does not join the row above.
  const split = (rows: string[]) =>
    splitMediaRuns(
      rows,
      (row) => /[A-Z]/.test(row),
      (row) => !row.startsWith('|'),
    );

  it('joins neighbours and leaves a lone picture alone', () => {
    expect(split(['|A', 'B', 'C', 'x', 'D', 'y', 'E', 'F'])).toEqual([
      ['|A', 'B', 'C'],
      ['E', 'F'],
    ]);
  });

  it('starts anew at a row that does not join', () => {
    expect(split(['|A', 'B', '|C', 'D'])).toEqual([
      ['|A', 'B'],
      ['|C', 'D'],
    ]);
  });

  it('starts under a text message of the same group', () => {
    expect(split(['|x', 'A', 'B'])).toEqual([['A', 'B']]);
  });
});

describe('nameMediaRuns', () => {
  it('keeps the name while pictures come and go at both ends', () => {
    const first = nameMediaRuns([['b', 'c']], new Map());
    const grown = nameMediaRuns([['a', 'b', 'c', 'd']], first.byId);
    const shrunk = nameMediaRuns([['c', 'd']], grown.byId);
    expect([first.names, grown.names, shrunk.names]).toEqual([['b'], ['b'], ['b']]);
  });

  it('never gives two runs one name', () => {
    const whole = nameMediaRuns([['a', 'b', 'c', 'd']], new Map());
    const { names } = nameMediaRuns(
      [
        ['c', 'd'],
        ['a', 'b'],
      ],
      whole.byId,
    );
    expect(new Set(names).size).toBe(2);
  });
});
