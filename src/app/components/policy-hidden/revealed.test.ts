import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isPolicyRevealed,
  POLICY_REVEALED_KEY,
  POLICY_REVEALED_LIMIT,
  revealPolicyHidden,
} from './revealed';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
  clear: () => store.clear(),
});

describe('policy reveal store', () => {
  beforeEach(() => store.clear());

  it('remembers a shown event per room', () => {
    expect(isPolicyRevealed('!r', '$e')).toBe(false);
    revealPolicyHidden('!r', '$e');
    expect(isPolicyRevealed('!r', '$e')).toBe(true);
    expect(isPolicyRevealed('!other', '$e')).toBe(false);
  });

  it('keeps only the newest entries', () => {
    for (let i = 0; i <= POLICY_REVEALED_LIMIT; i += 1) {
      revealPolicyHidden('!r', `$${i}`);
    }
    expect(isPolicyRevealed('!r', '$0')).toBe(false);
    expect(isPolicyRevealed('!r', `$${POLICY_REVEALED_LIMIT}`)).toBe(true);
    expect(JSON.parse(localStorage.getItem(POLICY_REVEALED_KEY) ?? '[]')).toHaveLength(
      POLICY_REVEALED_LIMIT,
    );
  });

  it('survives a corrupt value', () => {
    localStorage.setItem(POLICY_REVEALED_KEY, '{nope');
    expect(isPolicyRevealed('!r', '$e')).toBe(false);
    revealPolicyHidden('!r', '$e');
    expect(isPolicyRevealed('!r', '$e')).toBe(true);
  });
});
