import {
  BoldRule,
  CodeRule,
  EscapeRule,
  ItalicRule1,
  ItalicRule2,
  LinkRule,
  SpoilerRule,
  StrikeRule,
  UnderlineRule,
} from './rules';
import { InlineRuleFinder, findInlineRule, runInlineParser } from './runner';
import { InlineMDParser } from './type';

const LeveledRules = [
  BoldRule,
  ItalicRule1,
  UnderlineRule,
  ItalicRule2,
  StrikeRule,
  SpoilerRule,
  LinkRule,
  EscapeRule,
];

// A code span wins over every other rule wherever it is; the others compete by position.
const findRule: InlineRuleFinder = (text) => {
  const codeMatch = CodeRule.match(text);
  if (codeMatch) {
    return [CodeRule, codeMatch];
  }
  return findInlineRule(text, LeveledRules);
};

/**
 * Parses inline markdown text into HTML using defined rules.
 *
 * @param text - The markdown text to be parsed.
 * @returns The parsed HTML or the original text if no markdown was found.
 */
export const parseInlineMD: InlineMDParser = (text) =>
  runInlineParser(text, findRule, parseInlineMD);
