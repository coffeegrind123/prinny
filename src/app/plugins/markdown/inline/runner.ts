import { MatchResult, afterMatch, beforeMatch } from '../internal';
import { InlineMDParser, InlineMDRule } from './type';

/** Picks the rule to apply to a text, with its match, or nothing when no rule matches. */
export type InlineRuleFinder = (text: string) => [InlineMDRule, MatchResult] | undefined;

/** A finder for one rule. */
export const singleRule =
  (rule: InlineMDRule): InlineRuleFinder =>
  (text) => {
    const match = rule.match(text);
    return match ? [rule, match] : undefined;
  };

/**
 * Finds the rule that matches earliest in the text, to better handle nested rules. When several
 * match at the same index, the first one in `rules` wins.
 */
export const findInlineRule = (
  text: string,
  rules: InlineMDRule[],
): [InlineMDRule, MatchResult] | undefined => {
  let targetRule: InlineMDRule | undefined;
  let targetResult: MatchResult | undefined;

  rules.forEach((rule) => {
    const currentResult = rule.match(text);
    if (!currentResult || typeof currentResult.index !== 'number') {
      return;
    }
    if (!targetResult || currentResult.index < (targetResult.index ?? 0)) {
      targetResult = currentResult;
      targetRule = rule;
    }
  });

  return targetRule && targetResult ? [targetRule, targetResult] : undefined;
};

/**
 * Parses a text with the rule `find` picks at each step: the text before the match goes to
 * `parse`, the match becomes the rule's HTML, and the text after it is the next turn of the loop.
 * It used to be a nested call, so a text of thousands of marks (another person's profile, a long
 * paste) overflowed the stack. Now calls nest only as deep as the markup does.
 *
 * @returns The HTML, or the text itself when no rule matches.
 */
export const runInlineParser = (
  text: string,
  find: InlineRuleFinder,
  parse: InlineMDParser,
): string => {
  let html = '';
  let rest = text;
  while (rest !== '') {
    const found = find(rest);
    if (!found) {
      return html + rest;
    }
    const [rule, match] = found;
    html += parse(beforeMatch(rest, match)) + rule.html(parse, match);
    rest = afterMatch(rest, match);
  }
  return html;
};
