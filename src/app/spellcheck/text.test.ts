import { describe, expect, it } from 'vitest';
import {
  MASK,
  carryIssues,
  detectEnglish,
  editDistance,
  filterIssues,
  maskLines,
  maskTypedWord,
  mergeIssues,
} from './text';
import { Issue } from './types';

const issue = (text: string, word: string, ...fixes: string[]): Issue => ({
  start: text.indexOf(word),
  end: text.indexOf(word) + word.length,
  spelling: true,
  message: '',
  fixes,
});

/** What is left to check, with each hidden run shown as one `_`. */
const visible = (...lines: string[]): string[] =>
  maskLines(lines).map((line) => line.replace(new RegExp(`${MASK}+`, 'g'), '_'));

describe('maskLines', () => {
  it('hides what is not prose', () => {
    expect(visible('run `teh code` now')).toEqual(['run _ now']);
    expect(visible('see https://exmaple.com/foo ok')).toEqual(['see _ ok']);
    expect(visible('see exmaple.com/foo ok')).toEqual(['see _ ok']);
    expect(visible('hi @bob:exmple.org and #rom:exmple.org')).toEqual(['hi _ and _']);
    expect(visible('nice :partyparot: one')).toEqual(['nice _ one']);
    expect(visible('set foo_brr on v4l2')).toEqual(['set _ on _']);
  });

  it('hides a leading command only', () => {
    expect(visible('/myroomnik teh boss', '/tmp/x')).toEqual(['_ teh boss', '/tmp/x']);
  });

  it('hides a code fence that spans lines, and resumes after it', () => {
    expect(visible('a', '```js', 'teh', '```', 'b')).toEqual(['a', '_', '_', '_', 'b']);
  });

  it('keeps every offset', () => {
    const line = '😀 `x` teh https://a.example @me';
    expect(maskLines([line])[0]).toHaveLength(line.length);
    expect(maskLines([line])[0].indexOf('teh')).toBe(line.indexOf('teh'));
  });
});

describe('maskTypedWord', () => {
  it('hides the word that ends at the caret', () => {
    expect(maskTypedWord('hello tse', 9)).toBe(`hello ${MASK.repeat(3)}`);
    expect(maskTypedWord('hello tse, ok', 9)).toBe(`hello ${MASK.repeat(3)}, ok`);
  });

  it('leaves finished words alone', () => {
    expect(maskTypedWord('hello tset ', 11)).toBe('hello tset ');
    expect(maskTypedWord('hello tset', 8)).toBe('hello tset');
  });
});

describe('mergeIssues', () => {
  it('joins problems with the same word, spelling first', () => {
    const text = 'teh ofice';
    const split = { ...issue(text, 'ofice', 'of ice'), spelling: false, message: 'split' };
    const spelling = { ...issue(text, 'ofice', 'office', 'of ice'), message: 'spelling' };
    expect(mergeIssues([split, issue(text, 'teh', 'the'), spelling])).toEqual([
      issue(text, 'teh', 'the'),
      { ...spelling, fixes: ['office', 'of ice'] },
    ]);
  });
});

describe('filterIssues', () => {
  it('drops slang, accepted words and hidden text', () => {
    const text = `lol Prinnyland teh ${MASK}`;
    const issues = [
      issue(text, 'lol'),
      issue(text, 'Prinnyland'),
      issue(text, 'teh', 'the'),
      issue(text, MASK),
    ];
    expect(filterIssues(text, issues, new Set(['prinnyland']))).toEqual([issues[2]]);
  });

  it('keeps one of two overlapping problems', () => {
    const text = 'an tset';
    const issues = [issue(text, 'an tset', 'a test'), issue(text, 'tset', 'test')];
    expect(filterIssues(text, issues, new Set())).toEqual([issues[0]]);
  });
});

describe('carryIssues', () => {
  const before = 'teh cat, speling';
  const issues = [issue(before, 'teh', 'the'), issue(before, 'speling', 'spelling')];

  it('moves problems after the edit and keeps those before it', () => {
    const after = 'teh black cat, speling';
    const carried = carryIssues(before, after, issues);
    expect(carried.map((i) => after.slice(i.start, i.end))).toEqual(['teh', 'speling']);
  });

  it('drops a problem that was edited', () => {
    const after = 'the cat, speling';
    const carried = carryIssues(before, after, issues);
    expect(carried.map((i) => after.slice(i.start, i.end))).toEqual(['speling']);
  });
});

describe('editDistance', () => {
  it('counts a swap as one edit', () => {
    expect(editDistance('recieved', 'received')).toBe(1);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });
});

// The flagged words and suggestions are what harper.js 3.2.0 returned.
describe('detectEnglish', () => {
  const detect = (text: string, flagged: Record<string, string[]>) =>
    detectEnglish(
      [text],
      [Object.entries(flagged).map(([word, fixes]) => issue(text, word, ...fixes))],
      new Set(),
    );

  it('recognises English full of typos', () => {
    expect(
      detect('I recieved teh mesage yesturday', {
        recieved: ['received'],
        teh: ['the'],
        mesage: ['message'],
        yesturday: ['yesterday'],
      }),
    ).toBe(true);
    expect(detect('lol idk wat ur doing tbh', { lol: [], idk: [], ur: [], tbh: [] })).toBe(true);
  });

  it('recognises other languages', () => {
    expect(
      detect('Tämä on suomenkielinen viesti', {
        Tämä: ['Tam', 'Tame', 'Temp'],
        suomenkielinen: [],
        viesti: ['vest', 'visit', 'vista'],
      }),
    ).toBe(false);
    expect(detect('привет как дела', {})).toBe(false);
  });

  it('does not call a message foreign over one unknown word', () => {
    // "world" is hidden while it is being typed.
    expect(detect(`prinnify the ${MASK.repeat(5)}`, { prinnify: [] })).toBeUndefined();
    expect(detect('kubectl', { kubectl: [] })).toBeUndefined();
  });

  it('counts accepted words as known', () => {
    const text = 'prinnify kubectl now';
    const issues = [issue(text, 'prinnify'), issue(text, 'kubectl')];
    const accepted = new Set(['prinnify', 'kubectl']);
    expect(detectEnglish([text], [issues], accepted)).toBe(true);
  });

  it('does not guess from a few short words', () => {
    expect(detect('das ist gut', { das: ['dad'], ist: ['is'] })).toBeUndefined();
    expect(detect('teh', { teh: ['the'] })).toBeUndefined();
  });
});
