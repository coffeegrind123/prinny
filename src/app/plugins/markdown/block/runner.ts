import { MatchResult } from '../internal';
import { BlockMDParser, BlockMDRule } from './type';

/** A rule's first match in the text from `from` on; `match.index` is relative to `from`. */
type FoundMatch = { from: number; match: MatchResult | null };

/**
 * The rule's first match in the text from `pos` on. A match found from an earlier position holds
 * while it still lies ahead and `pos` starts a line: the block rules anchor on `^` (multiline),
 * which then matches the same places in both texts, and none looks behind. Otherwise (or once the
 * match was used) the rule scans again. A match can end inside a line (a closing code fence
 * followed by text), leaving `pos` mid-line, where `^` would newly match.
 */
const findMatch = (
  rule: BlockMDRule,
  text: string,
  pos: number,
  cached: FoundMatch | undefined,
): FoundMatch => {
  const startsLine = pos === 0 || text[pos - 1] === '\n';
  if (cached && (cached.from === pos || startsLine)) {
    if (!cached.match) {
      return cached;
    }
    if (cached.from + (cached.match.index ?? 0) >= pos) {
      return cached;
    }
  }
  return { from: pos, match: rule.match(text.slice(pos)) };
};

/**
 * Parses block-level markdown: at each step the first of `rules` (in order) that matches anywhere
 * in the rest of the text wins. The text before its match goes to `parse` (it holds no match of
 * that rule or any before it), the match becomes the rule's HTML, and the text after it is the
 * next turn of the loop. Text no rule matches goes to `plain`.
 *
 * The rest used to be a nested call, so thousands of blocks (a long paste, another person's
 * profile) overflowed the stack; calls now nest no deeper than there are rules. Each rule's next
 * match is kept between turns, so a text of many blocks is scanned once per rule rather than once
 * per block.
 */
export const runBlockRules = (
  text: string,
  rules: BlockMDRule[],
  parse: BlockMDParser,
  plain: (text: string, parseInline?: (txt: string) => string) => string,
  parseInline?: (txt: string) => string,
): string => {
  let html = '';
  let pos = 0;
  const found: (FoundMatch | undefined)[] = [];
  while (pos < text.length) {
    let rule: BlockMDRule | undefined;
    let hit: FoundMatch | undefined;
    for (let i = 0; i < rules.length; i += 1) {
      found[i] = findMatch(rules[i], text, pos, found[i]);
      if (found[i]?.match) {
        rule = rules[i];
        hit = found[i];
        break;
      }
    }
    const match = hit?.match;
    if (!rule || !hit || !match || match[0].length === 0) {
      return html + plain(text.slice(pos), parseInline);
    }

    const index = hit.from + (match.index ?? 0);
    html += parse(text.slice(pos, index), parseInline) + rule.html(match, parseInline);
    pos = index + match[0].length;
  }
  return html;
};
