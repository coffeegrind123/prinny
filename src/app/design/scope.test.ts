import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Design, PRINNY_CLASS, designClassNames, isDesign, resolveDesign } from './scope';
import { MOBILE_BREAKPOINT } from '../styles/breakpoints';

describe('designClassNames', () => {
  it('adds nothing for Classic, so its stylesheet applies untouched', () => {
    expect(designClassNames(Design.Classic, 'dark-theme')).toEqual([]);
  });

  it('scopes Prinny and names the theme its colours come from', () => {
    expect(designClassNames(Design.Prinny, 'nord-theme')).toEqual([
      PRINNY_CLASS,
      `${PRINNY_CLASS}-nord-theme`,
    ]);
  });
});

describe('isDesign', () => {
  it('accepts only known designs', () => {
    expect(isDesign('prinny')).toBe(true);
    expect(isDesign('classic')).toBe(true);
    expect(isDesign('liquid')).toBe(false);
    expect(isDesign(undefined)).toBe(false);
    expect(isDesign(1)).toBe(false);
  });
});

describe('resolveDesign', () => {
  it('moves everyone who saved a design before Classic had a name to Prinny', () => {
    // Every blob written then holds one of these two, chosen or not.
    expect(resolveDesign('prinny')).toBe(Design.Prinny);
    expect(resolveDesign('liquid')).toBe(Design.Prinny);
  });

  it('keeps a choice of Classic made since', () => {
    expect(resolveDesign(Design.Classic)).toBe(Design.Classic);
  });
});

describe('the phone breakpoint', () => {
  it('is the same in index.css as in the code', () => {
    const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
    const widths = [...css.matchAll(/max-width:\s*(\d+)px/g)].map((m) => Number(m[1]));
    expect(widths).not.toHaveLength(0);
    widths.forEach((width) => expect(width).toBe(MOBILE_BREAKPOINT));
  });
});
