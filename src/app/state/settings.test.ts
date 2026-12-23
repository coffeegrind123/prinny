import { beforeAll, describe, expect, it, vi } from 'vitest';

let stored: string | null = null;
let settings: typeof import('./settings');

beforeAll(async () => {
  // settings.ts reads localStorage as it loads.
  vi.stubGlobal('localStorage', { getItem: () => stored, setItem: () => undefined });
  settings = await import('./settings');
});

const checkerFor = (blob: object | null): string => {
  stored = blob && JSON.stringify(blob);
  return settings.getSettings().spellchecker;
};

describe('the spellchecker setting', () => {
  it('is Harper by default', () => {
    expect(checkerFor(null)).toBe('harper');
    expect(checkerFor({ disableSpellcheck: false })).toBe('harper');
  });

  it('stays off for someone who had disabled spellcheck', () => {
    expect(checkerFor({ disableSpellcheck: true })).toBe('off');
  });

  it('prefers an answer given in the new setting', () => {
    expect(checkerFor({ disableSpellcheck: true, spellchecker: 'system' })).toBe('system');
  });
});

describe('settings the Prinny design turned round', () => {
  const read = (blob: object | null) => {
    stored = blob && JSON.stringify(blob);
    const { roleNameColors, ownBubblesRight } = settings.getSettings();
    return { roleNameColors, ownBubblesRight };
  };

  it('takes the new defaults, whatever the old build had stored', () => {
    const fresh = { roleNameColors: false, ownBubblesRight: true };
    expect(read(null)).toEqual(fresh);
    expect(read({ legacyUsernameColor: false, bubbleOwnRight: false })).toEqual(fresh);
  });

  it('leaves Classic as it looked', () => {
    expect(
      read({ uiDesign: 'classic', legacyUsernameColor: false, bubbleOwnRight: false }),
    ).toEqual({ roleNameColors: true, ownBubblesRight: false });
  });

  it('keeps an answer given since', () => {
    expect(read({ uiDesign: 'prinny', roleNameColors: true, ownBubblesRight: false })).toEqual({
      roleNameColors: true,
      ownBubblesRight: false,
    });
  });
});
