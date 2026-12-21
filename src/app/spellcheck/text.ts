import { Issue } from './types';
import { CHAT_WORDS } from './chatWords';

/**
 * Stands in for text Harper must not judge. Harper treats it as an unknown
 * object, and it has the length of what it hides, so offsets stay valid.
 */
export const MASK = '\uFFFC';

const FENCE = /^\s*```/;
const COMMAND = /^\/[a-z][\w-]*/i;

const MASKED_PATTERNS = [
  // `code`
  /`[^`]+`/g,
  // https://example.com/path, matrix:r/room
  /[a-z][a-z0-9+.-]*:\/\/\S+/gi,
  // example.com/path
  /[\w-]+(?:\.[a-z]{2,})+(?:[/:?#]\S*)?/gi,
  // :shortcode:
  /:[\w+-]+:/g,
  // snake_case, v4l2
  /[\w-]*(?:_|\d[a-z]|[a-z]\d)[\w-]*/gi,
];
// @user:example.com, #room:example.com, but not the tail of a word
const HANDLE = /(^|[^\p{L}\p{N}])([@#][^\s]+)/gu;

const hide = (text: string): string => MASK.repeat(text.length);

const maskLine = (line: string): string =>
  MASKED_PATTERNS.reduce(
    (masked, pattern) => masked.replace(pattern, hide),
    line.replace(HANDLE, (_, before: string, handle: string) => before + hide(handle)),
  );

/** Hide commands, code, links and identifiers in consecutive lines of a message. */
export const maskLines = (lines: string[]): string[] => {
  let fenced = false;
  return lines.map((line, i) => {
    if (FENCE.test(line)) {
      fenced = !fenced;
      return hide(line);
    }
    if (fenced) return hide(line);
    return maskLine(i === 0 ? line.replace(COMMAND, hide) : line);
  });
};

const WORD = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;

/** The word ending at `offset`, if nothing continues it: the one being typed. */
export const maskTypedWord = (text: string, offset: number): string => {
  if (/^[\p{L}\p{M}'’]/u.test(text.slice(offset))) return text;
  const typed = text.slice(0, offset).match(/[\p{L}\p{M}'’-]+$/u)?.[0];
  if (!typed) return text;
  return text.slice(0, offset - typed.length) + hide(typed) + text.slice(offset);
};

export const normalizeWord = (word: string): string => word.trim().replace(/’/g, "'").toLowerCase();

const isChatWord = (word: string): boolean => CHAT_WORDS.has(normalizeWord(word));

/**
 * Sort problems, and join those several rules found in the same words: one
 * problem with every fix, the spelling rule's first.
 */
export const mergeIssues = (issues: Issue[]): Issue[] => {
  const merged = new Map<string, Issue>();
  [...issues]
    .sort((a, b) => a.start - b.start || a.end - b.end || +b.spelling - +a.spelling)
    .forEach((issue) => {
      const key = `${issue.start}:${issue.end}`;
      const first = merged.get(key);
      const fixes = Array.from(new Set([...(first?.fixes ?? []), ...issue.fixes]));
      merged.set(key, { ...(first ?? issue), fixes });
    });
  return Array.from(merged.values());
};

/** Drop problems in hidden text, chat slang, and words the reader accepted. */
export const filterIssues = (
  text: string,
  issues: Issue[],
  accepted: ReadonlySet<string>,
): Issue[] => {
  let lastEnd = 0;
  return issues.filter((issue) => {
    const problem = text.slice(issue.start, issue.end);
    if (problem.includes(MASK) || isChatWord(problem) || accepted.has(normalizeWord(problem))) {
      return false;
    }
    // Two rules can flag the same words; one underline, one menu.
    if (issue.start < lastEnd) return false;
    lastEnd = issue.end;
    return true;
  });
};

/**
 * Problems found in `before` that an edit left alone, moved to where they are
 * in `after`. Keeps underlines steady while the new text is being checked.
 */
export const carryIssues = (before: string, after: string, issues: Issue[]): Issue[] => {
  const shorter = Math.min(before.length, after.length);
  let head = 0;
  while (head < shorter && before[head] === after[head]) head += 1;
  let tail = 0;
  while (
    tail < shorter - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail += 1;
  }
  const shift = after.length - before.length;
  // Strict: a problem touching the edit may have become a different word.
  return issues.flatMap((issue) => {
    if (issue.end < head || before === after) return [issue];
    if (issue.start > before.length - tail) {
      return [{ ...issue, start: issue.start + shift, end: issue.end + shift }];
    }
    return [];
  });
};

/** Edits between two words, counting a swap of neighbours as one. */
export const editDistance = (a: string, b: string): number => {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = row;
  }
  return previous[b.length];
};

// How much one word says about the language. Short words prove little: "das"
// and "ist" are each one letter from an English word, and "es" is in Harper's
// dictionary.
const KNOWN = 1;
const KNOWN_SHORT = 0.5;
const TYPO = 0.75;
const UNKNOWN_SHORT = -0.25;
const FOREIGN = -1;
const FOREIGN_LETTERS = -1.5;

const KNOWN_SHORT_LENGTH = 3;
const UNKNOWN_SHORT_LENGTH = 4;
const LETTERS_PER_TYPO = 5;

const ENGLISH_SCORE = 1;
// Below what one unknown word scores, as names and jargon are unknown too.
const NOT_ENGLISH_SCORE = -1.25;

const scoreUnknown = (word: string, fixes: string[]): number => {
  if (/[^a-z'’]/i.test(word)) return FOREIGN_LETTERS;
  if (word.length <= UNKNOWN_SHORT_LENGTH) return UNKNOWN_SHORT;
  const typos = Math.floor(word.length / LETTERS_PER_TYPO);
  const close = fixes.some((fix) => editDistance(normalizeWord(word), normalizeWord(fix)) <= typos);
  return close ? TYPO : FOREIGN;
};

/**
 * Whether a text is English, or undefined when it says too little to tell.
 *
 * Harper only knows English, and its own `isLikelyEnglish` counts unknown
 * words, so it calls "I recieved teh mesage" foreign. The difference between a
 * typo and another language is that a typo has an English word next to it.
 */
export const detectEnglish = (
  texts: string[],
  issues: Issue[][],
  accepted: ReadonlySet<string>,
): boolean | undefined => {
  let score = 0;
  texts.forEach((text, i) => {
    for (const match of text.matchAll(WORD)) {
      const [word] = match;
      const at = match.index;
      const flagged = issues[i].find(
        (issue) => issue.start === at && issue.end === at + word.length && issue.fixes[0] !== '',
      );
      if (isChatWord(word) || accepted.has(normalizeWord(word))) {
        score += KNOWN_SHORT;
      } else if (!/[a-z]/i.test(word)) {
        // Harper skips other scripts instead of flagging them.
        score += FOREIGN;
      } else if (flagged) {
        score += scoreUnknown(word, flagged.fixes);
      } else {
        score += word.length <= KNOWN_SHORT_LENGTH ? KNOWN_SHORT : KNOWN;
      }
    }
  });
  if (score >= ENGLISH_SCORE) return true;
  if (score <= NOT_ENGLISH_SCORE) return false;
  return undefined;
};
