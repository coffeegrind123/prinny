import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatrixError } from 'matrix-js-sdk';
import { logoutReason, rememberLogoutReason, takeLogoutReason } from './sessionEnd';

const unknownToken = (data: Record<string, unknown>) =>
  new MatrixError({ errcode: 'M_UNKNOWN_TOKEN', ...data }, 401);

describe('logoutReason', () => {
  it("reads the server's reason", () => {
    expect(logoutReason(unknownToken({ error: 'Your account was locked' }))).toBe(
      'Your account was locked',
    );
  });

  it('falls back to a generic reason', () => {
    expect(logoutReason(unknownToken({}))).toBe('The server ended this session.');
    expect(logoutReason(undefined)).toBe('The server ended this session.');
    expect(logoutReason(unknownToken({ error: 42 }))).toBe('The server ended this session.');
  });
});

describe('the reason kept across the reload', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is read once', () => {
    rememberLogoutReason('Your account was locked');
    expect(takeLogoutReason()).toBe('Your account was locked');
    expect(takeLogoutReason()).toBeUndefined();
  });
});
