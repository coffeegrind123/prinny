import type { MatrixClient } from 'matrix-js-sdk';
import type { AccessTokens } from 'matrix-js-sdk/lib/http-api';
import { readSession, sessionStorageKey } from '../app/state/accounts';
import { getStoredTokens, setStoredTokens } from '../app/state/sessions';
import { RenewedTokens, updatePushSession } from '../app/utils/mobile-push';
import { settleWithin } from '../app/utils/settleWithin';
import { pushSessionToSW } from '../sw-session';

/**
 * Token lifecycle of an OAuth-native session (one made by sign in with QR).
 *
 * The SDK refreshes and revokes the tokens itself once it is given the refresh token and the
 * client ID. What it cannot know is that the same session lives in every tab of this origin.
 * Refresh tokens rotate: the server answers a refresh with a new pair and the old refresh token
 * stops working. A second tab spending the same refresh token is either refused or, on MAS,
 * answered with yet another pair while the first tab's new tokens are revoked; either way a tab
 * is logged out, and logging out clears the session for the whole origin. So:
 *
 *   tab A                        IndexedDB record                tab B
 *   refresh(R1) ──lock──> server ──> {A2, R2, spent [R1]}
 *                                                                refresh(R1)? never sent:
 *                                                                under the lock it reads R1
 *                                                                as spent and answers A2/R2
 *
 * Every refresh runs under one Web Lock, and inside it the record of what this session already
 * spent decides. The record is in IndexedDB, not localStorage: in Chromium each tab's renderer
 * holds its own copy of localStorage and other tabs' writes reach it later, so a tab that takes
 * the lock right after another tab's refresh still reads the old pair there (measured: 8 ms after,
 * in Chrome 159). IndexedDB reads see every committed write. localStorage still gets each pair,
 * for the next start and for `followStoredTokens`.
 */

// One lock and one record per account: each has tokens of its own.
const refreshLock = (userId: string) => `app.prinny.oauth-refresh:${userId}`;

type FetchFn = typeof globalThis.fetch;

const refreshTokenOf = (init?: RequestInit): string | undefined => {
  const { body } = init ?? {};
  if (!(body instanceof URLSearchParams)) return undefined;
  if (body.get('grant_type') !== 'refresh_token') return undefined;
  return body.get('refresh_token') ?? undefined;
};

const withLock = <T>(userId: string, fn: () => Promise<T>): Promise<T> => {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  // Without Web Locks a second tab can still race; the refresh itself works the same.
  if (!locks) return fn();
  return locks.request(refreshLock(userId), fn);
};

/** What every tab of the origin knows about this session's latest refresh. */
export type TokenRecord = {
  accessToken: string;
  refreshToken: string;
  /** Refresh tokens already spent in this session, oldest first. */
  spent: string[];
};

/** Where tabs leave the record for each other. */
export type TokenHandoff = {
  read: () => Promise<TokenRecord | undefined>;
  write: (record: TokenRecord) => Promise<void>;
};

/** Enough for a tab that slept through several rotations; older ones are long revoked. */
const SPENT_KEPT = 8;

const HANDOFF_DB = 'app.prinny.oauth';
const HANDOFF_STORE = 'handoff';
// The one record from before there could be a second account.
const LEGACY_HANDOFF_KEY = 'current';

const openHandoffDb = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(HANDOFF_DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(HANDOFF_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(`Could not open ${HANDOFF_DB}`));
  });

const inHandoffStore = async <T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> => {
  const db = await openHandoffDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(HANDOFF_STORE, mode);
      const req = run(tx.objectStore(HANDOFF_STORE));
      // Resolve on commit, not on the request: a write must be visible to the next tab before
      // this one releases the lock.
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  } finally {
    db.close();
  }
};

export const indexedDbHandoff = (userId: string): TokenHandoff => ({
  read: async () =>
    (await inHandoffStore('readonly', (store) => store.get(userId))) as TokenRecord | undefined,
  write: async (record) => {
    await inHandoffStore('readwrite', (store) => store.put(record, userId));
  },
});

/** Forget the record, at logout. The tokens in it are revoked by then, but they are secrets. */
export const clearTokenHandoff = async (userId: string): Promise<void> => {
  try {
    await inHandoffStore('readwrite', (store) => store.delete(userId));
    await inHandoffStore('readwrite', (store) => store.delete(LEGACY_HANDOFF_KEY));
  } catch {
    // No IndexedDB, or never opened: nothing to clear.
  }
};

/** The token endpoint's answer, rebuilt from the pair another tab got. */
const storedTokenResponse = (accessToken: string, refreshToken: string): Response =>
  new Response(
    JSON.stringify({
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );

/** The pair a successful refresh answered with. Reads a clone: the SDK reads the body itself. */
const readAnswer = async (
  res: Response,
  spent: string,
): Promise<{ accessToken: string; refreshToken: string } | undefined> => {
  if (!res.ok) return undefined;
  try {
    const json = (await res.clone().json()) as { access_token?: unknown; refresh_token?: unknown };
    if (typeof json.access_token !== 'string') return undefined;
    // A server that does not rotate answers without a refresh token; the old one stays valid.
    const refreshToken = typeof json.refresh_token === 'string' ? json.refresh_token : spent;
    return { accessToken: json.access_token, refreshToken };
  } catch {
    // The SDK reports an unreadable answer itself.
    return undefined;
  }
};

/**
 * A `fetch` for the client. Everything but a refresh grant goes straight through.
 * @param userId - the account whose tokens these are
 * @param baseFetch - the underlying fetch, global `fetch` by default (a parameter for tests)
 * @param handoff - where tabs share the record, IndexedDB by default (a parameter for tests)
 */
export const createOAuthFetch =
  (
    userId: string,
    baseFetch: FetchFn = (...args) => globalThis.fetch(...args),
    handoff: TokenHandoff = indexedDbHandoff(userId),
  ): FetchFn =>
  (input, init) => {
    const spending = refreshTokenOf(init);
    if (!spending) return baseFetch(input, init);

    return withLock(userId, async () => {
      // Without a readable record this tab can still refresh; it only loses the dedupe.
      const record = await handoff.read().catch(() => undefined);
      if (record && record.spent.includes(spending)) {
        return storedTokenResponse(record.accessToken, record.refreshToken);
      }

      const res = await baseFetch(input, init);
      const pair = await readAnswer(res, spending);
      if (!pair) return res;

      setStoredTokens(userId, pair.accessToken, pair.refreshToken);
      // Same session if the record's newest token is the one just spent; otherwise start over.
      const earlier = record && record.refreshToken === spending ? record.spent : [];
      await handoff
        .write({ ...pair, spent: [...earlier, spending].slice(-SPENT_KEPT) })
        .catch(() => undefined);
      return res;
    });
  };

/** The SDK's `onTokenRefresh`: keep storage and the service worker on the new access token. */
export const createTokenRefreshHandler =
  (userId: string, baseUrl: string) =>
  ({ accessToken, refreshToken }: AccessTokens): void => {
    setStoredTokens(userId, accessToken, refreshToken);
    pushSessionToSW(baseUrl, accessToken);
    const session = readSession(userId);
    if (session) updatePushSession(session);
  };

/**
 * Take over the tokens that the Android app renewed while no page was running. Only when they
 * continue from the refresh token stored here: anything else is older than what this page has.
 */
export const adoptRenewedTokens = async (
  userId: string,
  renewed: RenewedTokens | undefined,
  handoff: TokenHandoff = indexedDbHandoff(userId),
): Promise<void> => {
  const { refreshToken } = getStoredTokens(userId);
  if (renewed?.userId !== userId || !refreshToken || !renewed.spent.includes(refreshToken)) return;
  setStoredTokens(userId, renewed.accessToken, renewed.refreshToken);
  await handoff
    .write({
      accessToken: renewed.accessToken,
      refreshToken: renewed.refreshToken,
      spent: renewed.spent.filter((token) => token !== renewed.refreshToken),
    })
    .catch(() => undefined);
};

/**
 * Adopt tokens another tab stored. The SDK keeps the pair in `http.opts`, which is the object its
 * refresh logic reads, so a request that 401s after this retries with the new token instead of
 * spending the old refresh token.
 * @returns a function that stops following
 */
export const followStoredTokens = (
  mx: MatrixClient,
  userId: string,
  baseUrl: string,
): (() => void) => {
  const onStorage = (evt: StorageEvent) => {
    if (evt.key !== sessionStorageKey(userId)) return;
    const { accessToken, refreshToken } = getStoredTokens(userId);
    if (!accessToken || !refreshToken) return;
    const { opts } = mx.http;
    if (opts.accessToken === accessToken && opts.refreshToken === refreshToken) return;
    opts.accessToken = accessToken;
    opts.refreshToken = refreshToken;
    pushSessionToSW(baseUrl, accessToken);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
};

const REFRESH_SETTLE_MS = 5000;

/**
 * Wait for a refresh this account has under way, before a reload. The reload would drop the
 * answer, and with it the only refresh token that still works.
 */
export const settleTokenRefresh = async (userId: string): Promise<void> => {
  await settleWithin(
    withLock(userId, async () => undefined),
    REFRESH_SETTLE_MS,
  );
};
