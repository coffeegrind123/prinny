import { graphemes } from './graphemes';

export type TextLimits = {
  /** Characters shown. */
  limit: number;
  /** A text over the limit by no more than this is shown whole. */
  slack: number;
  /** Lines shown, counting only the text's own line breaks. */
  lines: number;
};

/** The classic length of a tweet. */
const CLASSIC_TWEET = 140;

export const EMBED_TEXT: TextLimits = { limit: CLASSIC_TWEET, slack: 40, lines: 6 };
/** A post quoted in another: about two lines beside its thumbnail. */
export const QUOTE_TEXT: TextLimits = { limit: 80, slack: 20, lines: 2 };

/** A word that would take more than this share of the text with it is cut through. */
const LONGEST_WORD = 0.3;

const cutLength = (text: string, limit: number): number => {
  let end = 0;
  let wordEnd = 0;
  // What does not fit in this many code units is never looked at.
  graphemes(text.slice(0, limit * 2)).every((grapheme) => {
    if (/^\s/.test(grapheme)) {
      wordEnd = end;
    }
    if (end + grapheme.length > limit) {
      return false;
    }
    end += grapheme.length;
    return true;
  });
  return wordEnd >= limit * (1 - LONGEST_WORD) ? wordEnd : end;
};

/** An ellipsis follows, and does not go after a full stop or a comma. */
const trimCut = (text: string): string => text.replace(/[\s.,;:…]+$/, '');

/** The start of a text too long to show whole, or undefined when it is not. */
export const clipText = (text: string, limits: TextLimits): string | undefined => {
  const whole = text.trimEnd();
  const lines = whole.split('\n');
  const tall = lines.length > limits.lines;
  const head = tall ? lines.slice(0, limits.lines).join('\n') : whole;
  if (head.length > limits.limit + limits.slack) {
    return trimCut(head.slice(0, cutLength(head, limits.limit)));
  }
  return tall ? trimCut(head) : undefined;
};
