import { replaceMatch } from '../internal';
import { BlockQuoteRule, CodeBlockRule, ESC_BLOCK_SEQ, HeadingRule, ListRule } from './rules';
import { runBlockRules } from './runner';
import { BlockMDParser } from './type';

// Code blocks are matched before anything else: their content is verbatim, so a `#`, `>` or `- `
// inside one must never reach the heading/quote/list rules.
const BLOCK_RULES = [CodeBlockRule, BlockQuoteRule, ListRule, HeadingRule];

// Lines no block rule matched; \n becomes <br/> to keep empty lines.
const parsePlainLines = (text: string, parseInline?: (txt: string) => string): string =>
  text
    .split('\n')
    .map((lineText) => {
      const match = lineText.match(ESC_BLOCK_SEQ);
      if (!match) {
        return parseInline?.(lineText) ?? lineText;
      }

      const [, g1] = match;
      return replaceMatch(lineText, match, g1, (t) => [parseInline?.(t) ?? t]).join('');
    })
    .join('<br/>');

/**
 * Parses block-level markdown text into HTML using defined block rules.
 *
 * @param text - The markdown text to be parsed.
 * @param parseInline - Optional function to parse inline elements.
 * @returns The parsed HTML or the original text if no block-level markdown was found.
 */
export const parseBlockMD: BlockMDParser = (text, parseInline) =>
  runBlockRules(text, BLOCK_RULES, parseBlockMD, parsePlainLines, parseInline);
