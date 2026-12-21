/*
 * Underlines are drawn with the CSS Custom Highlight API: ranges registered
 * under a name that `::highlight(name)` styles. Nothing is added to the DOM,
 * so slate's caret handling and a phone keyboard's composition never notice.
 */

export const SPELLING_HIGHLIGHT = 'prinny-spelling';
export const GRAMMAR_HIGHLIGHT = 'prinny-grammar';

export type HighlightName = typeof SPELLING_HIGHLIGHT | typeof GRAMMAR_HIGHLIGHT;

/** Without this (old webviews) the system spellchecker stays in charge. */
export const supportsHighlights = (): boolean =>
  typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';

const registered = (name: HighlightName): Highlight => {
  let highlight = CSS.highlights.get(name);
  if (!highlight) {
    highlight = new Highlight();
    CSS.highlights.set(name, highlight);
  }
  return highlight;
};

/** One field's share of the page-wide highlights. */
export class FieldHighlights {
  private drawn: { name: HighlightName; range: Range }[] = [];

  draw(ranges: { name: HighlightName; range: Range }[]): void {
    this.drawn.forEach(({ name, range }) => registered(name).delete(range));
    this.drawn = ranges;
    this.drawn.forEach(({ name, range }) => registered(name).add(range));
  }
}
