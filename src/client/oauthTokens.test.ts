import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatrixClient } from 'matrix-js-sdk';

vi.mock('../sw-session', () => ({ pushSessionToSW: vi.fn() }));

import { pushSessionToSW } from '../sw-session';
import { sessionStorageKey, writeSession } from '../app/state/accounts';
import { getStoredTokens } from '../app/state/sessions';
import {
  adoptRenewedTokens,
  createOAuthFetch,
  createTokenRefreshHandler,
  followStoredTokens,
  TokenHandoff,
  TokenRecord,
} from './oauthTokens';

const USER = '@alice:hs';

const store = (accessToken: string, refreshToken: string, userId = USER) =>
  writeSession({
    userId,
    baseUrl: 'https://hs',
    deviceId: 'D',
    accessToken,
    refreshToken,
    oauthClientId: 'C',
    stores: 'own',
  });
const stored = () => getStoredTokens(USER);

const TOKEN_URL = 'https://auth.example.org/oauth2/token';

const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
};

/** One Web Lock, as two tabs of an origin share it. */
const fakeLocks = () => {
  let tail = Promise.resolve();
  return {
    request: <T>(_name: string, fn: () => Promise<T>): Promise<T> => {
      const run = tail.then(fn);
      tail = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
};

/** The record tabs share, as IndexedDB keeps it: every tab reads what the last one wrote. */
const memoryHandoff = (): TokenHandoff => {
  let record: TokenRecord | undefined;
  return {
    read: async () => record,
    write: async (r) => {
      record = r;
    },
  };
};

const refreshInit = (refreshToken: string): RequestInit => ({
  method: 'POST',
  body: new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: 'C',
    refresh_token: refreshToken,
  }),
});

const tokenAnswer = (access: string, refresh: string) =>
  new Response(JSON.stringify({ access_token: access, refresh_token: refresh, expires_in: 300 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

let storage: ReturnType<typeof memoryStorage>;

beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('navigator', { locks: fakeLocks() });
  store('A1', 'R1');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(pushSessionToSW).mockClear();
});

describe('OAuth fetch', () => {
  it('passes every other request through untouched', async () => {
    const base = vi.fn(async () => new Response('{}'));
    const init = { method: 'GET' };
    await createOAuthFetch(USER, base)('https://hs/_matrix/client/v3/sync', init);
    expect(base).toHaveBeenCalledWith('https://hs/_matrix/client/v3/sync', init);
  });

  it('refreshes and stores the new pair before releasing the lock', async () => {
    const base = vi.fn(async () => tokenAnswer('A2', 'R2'));
    const res = await createOAuthFetch(USER, base)(TOKEN_URL, refreshInit('R1'));

    expect(base).toHaveBeenCalledTimes(1);
    expect(await res.json()).toMatchObject({ access_token: 'A2', refresh_token: 'R2' });
    expect(stored().accessToken).toBe('A2');
    expect(stored().refreshToken).toBe('R2');
  });

  it('answers with the shared pair when another tab already spent the refresh token', async () => {
    const handoff = memoryHandoff();
    await handoff.write({ accessToken: 'A2', refreshToken: 'R2', spent: ['R1'] });
    const base = vi.fn(async () => tokenAnswer('never', 'never'));

    const res = await createOAuthFetch(USER, base, handoff)(TOKEN_URL, refreshInit('R1'));

    expect(base).not.toHaveBeenCalled();
    expect(await res.json()).toMatchObject({ access_token: 'A2', refresh_token: 'R2' });
  });

  it('two tabs refreshing at once spend the refresh token once', async () => {
    let n = 1;
    const server = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const spent = (init?.body as URLSearchParams).get('refresh_token');
      if (spent !== `R${n}`) {
        return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      }
      n += 1;
      return tokenAnswer(`A${n}`, `R${n}`);
    });
    const handoff = memoryHandoff();
    const tabA = createOAuthFetch(USER, server, handoff);
    const tabB = createOAuthFetch(USER, server, handoff);

    const [a, b] = await Promise.all([
      tabA(TOKEN_URL, refreshInit('R1')),
      tabB(TOKEN_URL, refreshInit('R1')),
    ]);

    expect(server).toHaveBeenCalledTimes(1);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await b.json()).toMatchObject({ access_token: 'A2', refresh_token: 'R2' });
  });

  // Measured in Chrome 159 with two tabs: tab B took the lock 8 ms after tab A's refresh came
  // back and still read A's old refresh token from localStorage, because each renderer holds its
  // own copy and other tabs' writes reach it later. It spent the token again; MAS answered with a
  // second pair and revoked A's, and A was logged out (which signs out every tab of the origin).
  it('two tabs spend the refresh token once even when localStorage lags behind', async () => {
    const visible = new Map(storage.map);
    vi.stubGlobal('localStorage', {
      // What another renderer sees: writes from other tabs have not arrived yet.
      getItem: (k: string) => visible.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.map.set(k, v),
      removeItem: (k: string) => void storage.map.delete(k),
    });
    let n = 1;
    const server = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const spent = (init?.body as URLSearchParams).get('refresh_token');
      if (spent !== `R${n}`) {
        return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      }
      n += 1;
      return tokenAnswer(`A${n}`, `R${n}`);
    });
    const handoff = memoryHandoff();
    const tabA = createOAuthFetch(USER, server, handoff);
    const tabB = createOAuthFetch(USER, server, handoff);

    const [a, b] = await Promise.all([
      tabA(TOKEN_URL, refreshInit('R1')),
      tabB(TOKEN_URL, refreshInit('R1')),
    ]);

    expect(server).toHaveBeenCalledTimes(1);
    expect(await a.json()).toMatchObject({ access_token: 'A2', refresh_token: 'R2' });
    expect(await b.json()).toMatchObject({ access_token: 'A2', refresh_token: 'R2' });
  });

  it('a tab that missed several rotations gets the newest pair', async () => {
    const handoff = memoryHandoff();
    let n = 1;
    const server = vi.fn(async () => {
      n += 1;
      return tokenAnswer(`A${n}`, `R${n}`);
    });
    const tabA = createOAuthFetch(USER, server, handoff);
    await tabA(TOKEN_URL, refreshInit('R1'));
    await tabA(TOKEN_URL, refreshInit('R2'));

    const res = await createOAuthFetch(USER, server, handoff)(TOKEN_URL, refreshInit('R1'));

    expect(server).toHaveBeenCalledTimes(2);
    expect(await res.json()).toMatchObject({ access_token: 'A3', refresh_token: 'R3' });
  });

  it('spends a refresh token the record does not know, as from another session', async () => {
    const handoff = memoryHandoff();
    await createOAuthFetch(
      USER,
      vi.fn(async () => tokenAnswer('A2', 'R2')),
      handoff,
    )(TOKEN_URL, refreshInit('R1'));
    const base = vi.fn(async () => tokenAnswer('B2', 'S2'));

    const res = await createOAuthFetch(USER, base, handoff)(TOKEN_URL, refreshInit('S1'));

    expect(base).toHaveBeenCalledTimes(1);
    expect(await res.json()).toMatchObject({ access_token: 'B2', refresh_token: 'S2' });
  });

  it('refreshes anyway when the shared record cannot be read', async () => {
    const broken: TokenHandoff = {
      read: async () => {
        throw new Error('IndexedDB unavailable');
      },
      write: async () => {
        throw new Error('IndexedDB unavailable');
      },
    };
    const base = vi.fn(async () => tokenAnswer('A2', 'R2'));
    const res = await createOAuthFetch(USER, base, broken)(TOKEN_URL, refreshInit('R1'));
    expect(res.status).toBe(200);
    expect(stored().refreshToken).toBe('R2');
  });

  it('stores nothing from a failed refresh', async () => {
    const base = vi.fn(
      async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }),
    );
    const res = await createOAuthFetch(USER, base)(TOKEN_URL, refreshInit('R1'));
    expect(res.status).toBe(400);
    expect(stored().accessToken).toBe('A1');
    expect(stored().refreshToken).toBe('R1');
  });

  it('works without Web Locks', async () => {
    vi.stubGlobal('navigator', {});
    const base = vi.fn(async () => tokenAnswer('A2', 'R2'));
    await createOAuthFetch(USER, base)(TOKEN_URL, refreshInit('R1'));
    expect(stored().refreshToken).toBe('R2');
  });
});

describe('token refresh handler', () => {
  it('stores the pair and hands the access token to the service worker', () => {
    createTokenRefreshHandler(USER, 'https://hs')({ accessToken: 'A9', refreshToken: 'R9' });
    expect(stored().accessToken).toBe('A9');
    expect(stored().refreshToken).toBe('R9');
    expect(pushSessionToSW).toHaveBeenCalledWith('https://hs', 'A9');
  });
});

describe('following other tabs', () => {
  it('adopts a pair another tab stored', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const opts = { accessToken: 'A1', refreshToken: 'R1' };
    const mx = { http: { opts } } as unknown as MatrixClient;
    const stop = followStoredTokens(mx, USER, 'https://hs');

    store('A2', 'R2');
    target.dispatchEvent(Object.assign(new Event('storage'), { key: sessionStorageKey(USER) }));

    expect(opts).toEqual({ accessToken: 'A2', refreshToken: 'R2' });
    expect(pushSessionToSW).toHaveBeenCalledWith('https://hs', 'A2');

    stop();
    store('A3', 'R1');
    target.dispatchEvent(Object.assign(new Event('storage'), { key: sessionStorageKey(USER) }));
    expect(opts.accessToken).toBe('A2');
  });

  it('never adopts the tokens of another account', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const opts = { accessToken: 'A1', refreshToken: 'R1' };
    followStoredTokens({ http: { opts } } as unknown as MatrixClient, USER, 'https://hs');

    store('B1', 'S1', '@bob:hs');
    target.dispatchEvent(
      Object.assign(new Event('storage'), { key: sessionStorageKey('@bob:hs') }),
    );
    expect(opts).toEqual({ accessToken: 'A1', refreshToken: 'R1' });
  });

  it('ignores unrelated keys', () => {
    const target = new EventTarget();
    vi.stubGlobal('window', target);
    const opts = { accessToken: 'A1', refreshToken: 'R1' };
    followStoredTokens({ http: { opts } } as unknown as MatrixClient, USER, 'https://hs');

    store('A2', 'R1');
    target.dispatchEvent(Object.assign(new Event('storage'), { key: 'settings' }));
    expect(opts.accessToken).toBe('A1');
  });
});

describe('adoptRenewedTokens', () => {
  const renewed = { userId: USER, accessToken: 'A3', refreshToken: 'R3', spent: ['R1', 'R2'] };
  const handoff = () => {
    const written: TokenRecord[] = [];
    return {
      written,
      read: async () => undefined,
      write: async (record: TokenRecord) => void written.push(record),
    };
  };

  it('continues from what Android renewed while the page was gone', async () => {
    store('A1', 'R1');
    const h = handoff();
    await adoptRenewedTokens(USER, renewed, h);
    expect(stored()).toEqual({ accessToken: 'A3', refreshToken: 'R3' });
    expect(h.written).toEqual([{ accessToken: 'A3', refreshToken: 'R3', spent: ['R1', 'R2'] }]);
  });

  // Taking an older pair would sign the user out.
  it('keeps its own tokens when they are not the ones that were spent', async () => {
    store('A9', 'R9');
    await adoptRenewedTokens(USER, renewed, handoff());
    expect(stored()).toEqual({ accessToken: 'A9', refreshToken: 'R9' });
  });

  it("does not take another account's tokens, or none", async () => {
    store('A1', 'R1');
    await adoptRenewedTokens(USER, { ...renewed, userId: '@bob:hs' }, handoff());
    await adoptRenewedTokens(USER, undefined, handoff());
    expect(stored()).toEqual({ accessToken: 'A1', refreshToken: 'R1' });
  });
});
