import { describe, expect, it } from 'vitest';
import {
  contrast,
  derivePrinnyTokens,
  MENTION_AMBER,
  mix,
  prinnyColorData,
  readableNameColor,
} from './palette';
import { prinnyPalettes } from './themes';

const AA = 4.5;

describe.each(Object.entries(prinnyPalettes))('%s in the Prinny design', (_id, palette) => {
  const tokens = derivePrinnyTokens(palette);
  const colors = prinnyColorData(tokens);

  it('keeps four distinct surfaces', () => {
    const { canvas, page, inset, raised } = tokens;
    expect(canvas).not.toBe(page);
    expect(page).not.toBe(inset);
    expect(inset).not.toBe(raised);
  });

  it('reads on every surface, hovered included', () => {
    const { canvas, page, inset, raised, ink, ink2, good, warn, bad, link } = tokens;
    [canvas, page, inset, raised].forEach((fill) => {
      [fill, mix(fill, ink, 0.06)].forEach((background) => {
        [ink, ink2, good, warn, bad, link].forEach((text) => {
          expect(contrast(text, background)).toBeGreaterThanOrEqual(AA);
        });
      });
    });
  });

  it('reads on the accent, the status colours and their soft fills', () => {
    (['Primary', 'Success', 'Warning', 'Critical'] as const).forEach((role) => {
      const { Main, OnMain, Container, ContainerActive, OnContainer } = colors[role];
      expect(contrast(OnMain, Main)).toBeGreaterThanOrEqual(AA);
      expect(contrast(OnContainer, Container)).toBeGreaterThanOrEqual(AA);
      expect(contrast(OnContainer, ContainerActive)).toBeGreaterThanOrEqual(AA);
    });
  });

  it('reads in code blocks', () => {
    Object.values(tokens.code).forEach((text) => {
      expect(contrast(text, tokens.inset)).toBeGreaterThanOrEqual(AA);
    });
  });

  it('makes any role colour readable as a name, and leaves nonsense alone', () => {
    ['#8a2be2', '#000000', '#ffffff', '#ff0000', '#00ff00', 'navy'].forEach((role) => {
      expect(contrast(readableNameColor(role, palette), tokens.page)).toBeGreaterThanOrEqual(AA);
    });
    expect(readableNameColor('not a colour', palette)).toBe('not a colour');
  });

  it('gives eight name colours that read on the page and on a mention', () => {
    // PrinnyShell.css.ts washes a mention with this much amber, the second while hovered.
    const mentions = [0.08, 0.13].map((amount) => mix(tokens.page, MENTION_AMBER, amount));
    expect(new Set(tokens.users).size).toBe(8);
    [tokens.page, ...mentions].forEach((background) => {
      [...tokens.users, tokens.ink, tokens.ink2, tokens.link].forEach((text) => {
        expect(contrast(text, background)).toBeGreaterThanOrEqual(AA);
      });
      expect(contrast(readableNameColor('#8a2be2', palette), background)).toBeGreaterThanOrEqual(
        AA,
      );
    });
  });
});
