/**
 * The accounts signed in on this device, and where each keeps its data.
 *
 *   prinny.activeAccount                      the account a new tab opens
 *   prinny.account:@alice:one.example|session its session (see StoredSession)
 *   prinny.account:@alice:one.example|<key>   anything else that is hers: drafts, read markers...
 *   settings, mediaVolume, ...                the device's own, shared by every account
 *
 * One account is active at a time. A tab decides which one when it loads and never changes its
 * mind: a switch reloads it. Until that reload, what it writes still goes to the account it shows.
 */

export type StoredSession = {
  baseUrl: string;
  userId: string;
  deviceId: string;
  accessToken: string;
  refreshToken?: string;
  /** Set for an OAuth-native session (sign in with QR): the client ID its tokens were issued to. */
  oauthClientId?: string;
  /**
   * `default`: the database names from before there could be a second account, which the first
   * one keeps so that nobody has to sign in again. `own`: named after the user and device.
   */
  stores: 'default' | 'own';
  /** The server ended this session. Only the ID is kept, to offer signing in again. */
  signedOut?: true;
};

/** What the card shows for an account that is not running. */
export type AccountProfile = {
  displayName?: string;
  /** A small picture as a data URL: the account's server would want its token for the original. */
  avatar?: string;
  lastUsed?: number;
};

const ACCOUNT_PREFIX = 'prinny.account:';
export const ACTIVE_ACCOUNT_KEY = 'prinny.activeAccount';
// In sessionStorage: it is this tab that shows the sign-in pages, through an SSO redirect too.
const ADDING_KEY = 'prinny.addingAccount';
/** Databases a logout could not delete yet; see client/databaseDeletes. */
export const PENDING_DELETES_KEY = 'prinny.pendingDatabaseDeletes';
const SESSION = 'session';
const PROFILE = 'profile';

// A server name cannot hold a "|", so one account's prefix never starts another's.
const scoped = (userId: string, key: string): string => `${ACCOUNT_PREFIX}${userId}|${key}`;

export const sessionStorageKey = (userId: string): string => scoped(userId, SESSION);

const allKeys = (): string[] =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(
    (key): key is string => key !== null,
  );

const readJson = <T>(key: string): T | undefined => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof value === 'object' && value !== null ? (value as T) : undefined;
  } catch {
    return undefined;
  }
};

export const readSession = (userId: string): StoredSession | undefined => {
  const session = readJson<StoredSession>(sessionStorageKey(userId));
  return session?.userId === userId ? session : undefined;
};

export const writeSession = (session: StoredSession): void =>
  localStorage.setItem(sessionStorageKey(session.userId), JSON.stringify(session));

/* ── Data from before there could be a second account ───────────────────────── */

const LEGACY_SESSION = {
  baseUrl: 'cinny_hs_base_url',
  userId: 'cinny_user_id',
  deviceId: 'cinny_device_id',
  accessToken: 'cinny_access_token',
  refreshToken: 'cinny_refresh_token',
  oauthClientId: 'cinny_oauth_client_id',
} as const;

const LEGACY_ACCOUNT_KEYS = [
  'app.prinny.cryptoDatabasePrefix',
  'app.prinny.policyRevealed',
  'app.prinny.read_markers',
  'dismissedUrlPreviews',
  'gifFavorites',
  'prinny.chosenPresence',
  'prinny.messageDrafts',
  'spaceRooms',
];
const LEGACY_ACCOUNT_KEY_PREFIXES = [
  'app.prinny.deviceKeysHistory:',
  'app.prinny.eventIndex.initialized:',
  'app.prinny.policyRules.',
  'callPreferences',
  'closedLobbyCategories',
  'closedNavCategories',
  'key_backup_restore_baseline:',
  'key_backup_restore_declined:',
  'key_backup_restored:',
  // The SDK's unsent events and sync filters.
  'mx_pending_events_',
  'mxjssdk_memory_filter_',
  'navToActivePath',
  'openedSidebarFolder',
  'prinny.msc4483.adk:',
  'verification_gate_dismissed:',
];

/**
 * Turn the one session an earlier build stored into an account. The session's own keys go last,
 * so a move that is cut short is taken up again on the next load.
 */
const adoptLegacySession = (): void => {
  const read = (key: string) => localStorage.getItem(key) ?? undefined;
  const baseUrl = read(LEGACY_SESSION.baseUrl);
  const userId = read(LEGACY_SESSION.userId);
  const deviceId = read(LEGACY_SESSION.deviceId);
  const accessToken = read(LEGACY_SESSION.accessToken);
  if (!baseUrl || !userId || !deviceId || !accessToken) return;

  allKeys()
    .filter(
      (key) =>
        LEGACY_ACCOUNT_KEYS.includes(key) ||
        LEGACY_ACCOUNT_KEY_PREFIXES.some((prefix) => key.startsWith(prefix)),
    )
    .forEach((key) => {
      const value = localStorage.getItem(key);
      // Removed first: a full storage could not hold the two copies at once.
      localStorage.removeItem(key);
      if (value !== null) localStorage.setItem(scoped(userId, key), value);
    });

  writeSession({
    baseUrl,
    userId,
    deviceId,
    accessToken,
    refreshToken: read(LEGACY_SESSION.refreshToken),
    oauthClientId: read(LEGACY_SESSION.oauthClientId),
    stores: 'default',
  });
  localStorage.setItem(ACTIVE_ACCOUNT_KEY, userId);
  Object.values(LEGACY_SESSION).forEach((key) => localStorage.removeItem(key));
};

/* ── This tab's account ─────────────────────────────────────────────────────── */

export const isAddingAccount = (): boolean => {
  try {
    return sessionStorage.getItem(ADDING_KEY) !== null;
  } catch {
    return false;
  }
};

const chooseAccount = (): string | undefined => {
  try {
    adoptLegacySession();
    return isAddingAccount() ? undefined : (localStorage.getItem(ACTIVE_ACCOUNT_KEY) ?? undefined);
  } catch {
    // Storage blocked: nobody is signed in.
    return undefined;
  }
};

// Chosen as this module loads, before any module that reads its data from storage.
let current = chooseAccount();

/** The account this tab shows; undefined on the sign-in pages. */
export const activeAccountId = (): string | undefined => current;

/** Make this tab, and every tab opened from now on, use the account. */
export const setActiveAccount = (userId: string): void => {
  current = userId;
  localStorage.setItem(ACTIVE_ACCOUNT_KEY, userId);
  const key = scoped(userId, PROFILE);
  localStorage.setItem(
    key,
    JSON.stringify({ ...readJson<AccountProfile>(key), lastUsed: Date.now() }),
  );
  stopAddingAccount();
};

/**
 * The next load of this tab shows the sign-in pages; every account stays as it is. `userId` names
 * an account to sign in to again.
 */
export const startAddingAccount = (userId = ''): void => sessionStorage.setItem(ADDING_KEY, userId);

/** The account that adding another one was started from, and that cancelling opens again. */
export const accountToReturnTo = (): string | undefined => {
  if (!isAddingAccount()) return undefined;
  const userId = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
  const session = userId ? readSession(userId) : undefined;
  return session && !session.signedOut ? session.userId : undefined;
};

/** The account the sign-in pages are open for, when it is one that was here before. */
export const signingInAgainAs = (): string | undefined => {
  try {
    return sessionStorage.getItem(ADDING_KEY) || undefined;
  } catch {
    return undefined;
  }
};

export const stopAddingAccount = (): void => {
  try {
    sessionStorage.removeItem(ADDING_KEY);
  } catch {
    // Storage blocked: it was never set.
  }
};

/* ── Every account ──────────────────────────────────────────────────────────── */

export type Account = StoredSession & { profile: AccountProfile };

/** Every account on this device, the last used first. */
export const getAccounts = (): Account[] => {
  try {
    return allKeys()
      .filter((key) => key.startsWith(ACCOUNT_PREFIX) && key.endsWith(`|${SESSION}`))
      .map((key) => readSession(key.slice(ACCOUNT_PREFIX.length, -SESSION.length - 1)))
      .filter((session): session is StoredSession => session !== undefined)
      .map((session) => ({
        ...session,
        profile: readJson<AccountProfile>(scoped(session.userId, PROFILE)) ?? {},
      }))
      .sort((a, b) => (b.profile.lastUsed ?? 0) - (a.profile.lastUsed ?? 0));
  } catch {
    return [];
  }
};

/** The accounts this tab could switch to. */
export const getOtherAccounts = (): Account[] =>
  getAccounts().filter(({ userId, signedOut }) => userId !== current && !signedOut);

export const saveAccountProfile = (userId: string, profile: AccountProfile): void => {
  const key = scoped(userId, PROFILE);
  try {
    localStorage.setItem(key, JSON.stringify({ ...readJson<AccountProfile>(key), ...profile }));
  } catch {
    // Storage full: the card falls back to the ID and its initials.
  }
};

/** Choose the account to open next. False when it has no session to open. */
export const activateAccount = (userId: string): boolean => {
  const session = readSession(userId);
  if (!session || session.signedOut) return false;
  localStorage.setItem(ACTIVE_ACCOUNT_KEY, userId);
  saveAccountProfile(userId, { lastUsed: Date.now() });
  return true;
};

/** Clear localStorage for a device nobody is signed in on any more. */
export const wipeDevice = (): void => {
  const pendingDeletes = localStorage.getItem(PENDING_DELETES_KEY);
  localStorage.clear();
  if (pendingDeletes !== null) localStorage.setItem(PENDING_DELETES_KEY, pendingDeletes);
};

/**
 * Remove an account's data from localStorage and choose the one to open next, which is returned.
 * With no other account to open, everything goes, the device's settings included.
 *
 * `keepListed` leaves its ID in the list, marked as signed out.
 */
export const forgetAccount = (
  userId: string,
  { keepListed = false }: { keepListed?: boolean } = {},
): string | undefined => {
  const account = getAccounts().find((a) => a.userId === userId);
  const next = getAccounts().find((a) => a.userId !== userId && !a.signedOut);
  if (!next) {
    wipeDevice();
    return undefined;
  }

  const prefix = scoped(userId, '');
  allKeys()
    .filter((key) => key.startsWith(prefix))
    .forEach((key) => localStorage.removeItem(key));
  if (keepListed && account) {
    const { baseUrl, profile } = account;
    writeSession({
      baseUrl,
      userId,
      deviceId: '',
      accessToken: '',
      stores: 'own',
      signedOut: true,
    });
    saveAccountProfile(userId, profile);
  }
  activateAccount(next.userId);
  return next.userId;
};

/* ── Where an account keeps its data ────────────────────────────────────────── */

export type AccountStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** localStorage as one account sees it. */
export const storageOf = (userId: string): AccountStorage => ({
  getItem: (key) => localStorage.getItem(scoped(userId, key)),
  setItem: (key, value) => localStorage.setItem(scoped(userId, key), value),
  removeItem: (key) => localStorage.removeItem(scoped(userId, key)),
});

/** The localStorage key behind one of this tab's account's keys, for `storage` events. */
export const accountStorageKey = (key: string): string => {
  const userId = activeAccountId();
  return userId ? scoped(userId, key) : key;
};

/** localStorage for whatever belongs to the account and not to the device. */
export const accountStorage: AccountStorage = {
  getItem: (key) => localStorage.getItem(accountStorageKey(key)),
  setItem: (key, value) => localStorage.setItem(accountStorageKey(key), value),
  removeItem: (key) => localStorage.removeItem(accountStorageKey(key)),
};

const SDK_DB_PREFIX = 'matrix-js-sdk';
const RUST_CRYPTO_DB_SUFFIXES = ['::matrix-sdk-crypto', '::matrix-sdk-crypto-meta'];
const CRYPTO_PREFIX_KEY = 'app.prinny.cryptoDatabasePrefix';
const DEFAULT_SYNC_STORE = 'web-sync-store';
export const LEGACY_CRYPTO_DB = 'crypto-store';

type SessionId = Pick<StoredSession, 'userId' | 'deviceId' | 'stores'>;

const deviceCryptoPrefix = (deviceId: string) => `${SDK_DB_PREFIX}:${deviceId}`;

/**
 * Move a `default` session to a crypto database of its own, and remember it. Needed when the
 * default one holds another device's keys, left by a logout that could not delete it.
 */
export const moveToDeviceCryptoStore = (session: SessionId): void =>
  storageOf(session.userId).setItem(CRYPTO_PREFIX_KEY, deviceCryptoPrefix(session.deviceId));

/** The IndexedDB databases of a session, and nobody else's. */
export const accountDatabases = (session: SessionId) => {
  const { userId, deviceId, stores } = session;
  const crypto = (prefix: string) => RUST_CRYPTO_DB_SUFFIXES.map((suffix) => prefix + suffix);

  if (stores === 'own') {
    const syncStore = `${DEFAULT_SYNC_STORE}:${userId}:${deviceId}`;
    const cryptoPrefix = `${SDK_DB_PREFIX}:${userId}:${deviceId}`;
    return {
      syncStore,
      cryptoPrefix,
      all: [`${SDK_DB_PREFIX}:${syncStore}`, ...crypto(cryptoPrefix)],
    };
  }

  const ownPrefix = deviceCryptoPrefix(deviceId);
  const moved = storageOf(userId).getItem(CRYPTO_PREFIX_KEY) === ownPrefix;
  return {
    syncStore: DEFAULT_SYNC_STORE,
    /** Undefined is the SDK's default. */
    cryptoPrefix: moved ? ownPrefix : undefined,
    all: [
      `${SDK_DB_PREFIX}:${DEFAULT_SYNC_STORE}`,
      LEGACY_CRYPTO_DB,
      ...crypto(SDK_DB_PREFIX),
      ...(moved ? crypto(ownPrefix) : []),
    ],
  };
};
