import { describe, expect, it } from 'vitest';
import { findKitchenEmoji, kitchenEmojis, kitchenPartners } from '.';

/** emojibase's Smileys & Emotion. */
const SMILEYS = 0;
const partnersOf = (codepoint: string) => kitchenPartners(findKitchenEmoji(codepoint)!);

describe('kitchenPartners', () => {
  it('puts a face’s mixes with other faces last: they look like ordinary emoji', () => {
    const groups = partnersOf('1f600').map(({ partner }) => partner.emoji.group);
    const firstFace = groups.indexOf(SMILEYS);
    expect(firstFace).toBeGreaterThan(100);
    expect(groups.slice(firstFace).every((group) => group === SMILEYS)).toBe(true);
    expect(groups).toHaveLength(619);
  });

  it('keeps the catalogue’s order for anything else', () => {
    const ranks = partnersOf('1f431').map(({ partner }) => kitchenEmojis.indexOf(partner));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});
