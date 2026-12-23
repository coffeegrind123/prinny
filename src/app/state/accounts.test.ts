import { beforeEach, describe, expect, it, vi } from 'vitest';

const ALICE = '@alice:one.example';
const BOB = '@bob:two.example';

/** localStorage and sessionStorage as a browser keeps them. */
const fakeStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
    map,
  };
};

let local: ReturnType<typeof fakeStorage>;
let tab: ReturnType<typeof fakeStorage>;

/** The modules as a page load evaluates them: which account a tab is on is decided once. */
const load = async () => {
  vi.resetModules();
  return {
    ...(await import('./accounts')),
    ...(await import('./sessions')),
  };
};

const signIn = async (userId: string, deviceId = 'DEV', baseUrl = 'https://hs.example') => {
  const m = await load();
  m.startAddingAccount();
  const adding = await load();
  adding.storeSession('token-' + deviceId, deviceId, userId, baseUrl);
};

beforeEach(() => {
  local = fakeStorage();
  tab = fakeStorage();
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', tab);
});

describe('a session stored by a build with one account', () => {
  const legacy = {
    cinny_access_token: 'tok',
    cinny_device_id: 'OLD',
    cinny_user_id: ALICE,
    cinny_hs_base_url: 'https://one.example',
  };

  it('is kept, with the databases it already has', async () => {
    Object.entries(legacy).forEach(([k, v]) => local.setItem(k, v));
    const { getActiveSession } = await load();

    expect(getActiveSession()).toMatchObject({
      accessToken: 'tok',
      deviceId: 'OLD',
      userId: ALICE,
      baseUrl: 'https://one.example',
      stores: 'default',
    });
    expect(local.getItem('cinny_access_token')).toBeNull();
  });

  it('keeps an OAuth session refreshable', async () => {
    Object.entries({
      ...legacy,
      cinny_refresh_token: 'R1',
      cinny_oauth_client_id: 'C',
    }).forEach(([k, v]) => local.setItem(k, v));
    const { getActiveSession } = await load();
    expect(getActiveSession()).toMatchObject({ refreshToken: 'R1', oauthClientId: 'C' });
  });

  it('takes its data along and leaves what belongs to the device', async () => {
    Object.entries(legacy).forEach(([k, v]) => local.setItem(k, v));
    const own = {
      'prinny.messageDrafts': '{"!r":[]}',
      'app.prinny.read_markers': '{"!r":1}',
      'prinny.chosenPresence': 'offline',
      'mx_pending_events_!r:one.example': '[]',
      [`prinny.msc4483.adk:${ALICE}`]: 'secret',
      [`navToActivePath${ALICE}`]: '{}',
      [`key_backup_restored:${ALICE}:OLD:1`]: '1',
    };
    Object.entries(own).forEach(([k, v]) => local.setItem(k, v));
    local.setItem('settings', '{"themeId":"x"}');
    local.setItem('mediaVolume', '1');

    const { accountStorage } = await load();
    Object.entries(own).forEach(([k, v]) => {
      expect(accountStorage.getItem(k), k).toBe(v);
      expect(local.getItem(k), k).toBeNull();
    });
    expect(local.getItem('settings')).toBe('{"themeId":"x"}');
    expect(local.getItem('mediaVolume')).toBe('1');
  });

  it('finishes a move that was cut short', async () => {
    Object.entries(legacy).forEach(([k, v]) => local.setItem(k, v));
    local.setItem('prinny.messageDrafts', 'new');
    await load();
    // A crash after the session was written but before the old keys were removed.
    Object.entries(legacy).forEach(([k, v]) => local.setItem(k, v));
    const { getActiveSession, accountStorage } = await load();
    expect(getActiveSession()).toMatchObject({ userId: ALICE, stores: 'default' });
    expect(accountStorage.getItem('prinny.messageDrafts')).toBe('new');
  });

  it('is ignored when incomplete', async () => {
    local.setItem('cinny_access_token', 'tok');
    const { getActiveSession } = await load();
    expect(getActiveSession()).toBeUndefined();
  });
});

describe('two accounts', () => {
  it('see nothing of each other', async () => {
    await signIn(ALICE);
    (await load()).accountStorage.setItem('prinny.messageDrafts', 'from alice');
    await signIn(BOB);
    const bob = await load();
    expect(bob.getActiveSession()?.userId).toBe(BOB);
    expect(bob.accountStorage.getItem('prinny.messageDrafts')).toBeNull();
    bob.accountStorage.setItem('prinny.messageDrafts', 'from bob');

    bob.activateAccount(ALICE);
    expect((await load()).accountStorage.getItem('prinny.messageDrafts')).toBe('from alice');
  });

  it('have databases of their own, also on the same device ID', async () => {
    await signIn(ALICE, 'SAME');
    await signIn(BOB, 'SAME');
    const { getAccounts, accountDatabases } = await load();
    const names = getAccounts().flatMap((a) => accountDatabases(a).all);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
  });

  it('keep their own tokens when one is refreshed', async () => {
    await signIn(ALICE);
    await signIn(BOB);
    const m = await load();
    m.setStoredTokens(ALICE, 'fresh', 'R2');
    expect(m.getStoredTokens(ALICE)).toEqual({ accessToken: 'fresh', refreshToken: 'R2' });
    expect(m.getActiveSession()?.accessToken).toBe('token-DEV');
  });

  it('stay put in this tab when another tab switches', async () => {
    await signIn(ALICE);
    await signIn(BOB);
    const here = await load();
    local.setItem('prinny.activeAccount', ALICE);
    here.accountStorage.setItem('prinny.messageDrafts', 'typed as bob');
    expect(here.getActiveSession()?.userId).toBe(BOB);
    expect((await load()).accountStorage.getItem('prinny.messageDrafts')).toBeNull();
  });
});

describe('forgetting an account', () => {
  it('leaves the other one whole and opens it', async () => {
    await signIn(ALICE);
    (await load()).accountStorage.setItem('prinny.messageDrafts', 'from alice');
    await signIn(BOB);
    local.setItem('settings', '{"themeId":"x"}');
    const bob = await load();
    bob.accountStorage.setItem(`prinny.msc4483.adk:${BOB}`, 'secret');

    expect(bob.forgetAccount(BOB)).toBe(ALICE);
    expect([...local.map.keys()].filter((k) => k.includes(BOB))).toEqual([]);
    const after = await load();
    expect(after.getActiveSession()?.userId).toBe(ALICE);
    expect(after.accountStorage.getItem('prinny.messageDrafts')).toBe('from alice');
    expect(local.getItem('settings')).toBe('{"themeId":"x"}');
  });

  it('does not take one whose ID merely starts the same', async () => {
    await signIn('@bob:two.example:8448');
    await signIn(BOB);
    const m = await load();
    m.forgetAccount(BOB);
    expect(m.getAccounts().map((a) => a.userId)).toEqual(['@bob:two.example:8448']);
  });

  it('clears everything with the last one, as before', async () => {
    await signIn(ALICE);
    local.setItem('settings', '{}');
    const m = await load();
    expect(m.forgetAccount(ALICE)).toBeUndefined();
    expect(local.length).toBe(0);
  });

  it('keeps one the server signed out in the list, without its secrets', async () => {
    await signIn(ALICE);
    await signIn(BOB);
    const m = await load();
    m.accountStorage.setItem('prinny.messageDrafts', 'x');
    expect(m.forgetAccount(BOB, { keepListed: true })).toBe(ALICE);
    const after = await load();
    const bob = after.getAccounts().find((a) => a.userId === BOB);
    expect(bob).toMatchObject({ signedOut: true, accessToken: '' });
    expect([...local.map.keys()].filter((k) => k.includes(BOB)).length).toBeLessThanOrEqual(2);
    expect(after.activateAccount(BOB)).toBe(false);
  });
});

describe('adding an account', () => {
  it('shows the sign-in pages in this tab only, and can be cancelled', async () => {
    await signIn(ALICE);
    (await load()).startAddingAccount();
    const adding = await load();
    expect(adding.getActiveSession()).toBeUndefined();
    expect(adding.isAddingAccount()).toBe(true);
    expect(adding.accountToReturnTo()).toBe(ALICE);

    adding.stopAddingAccount();
    expect((await load()).getActiveSession()?.userId).toBe(ALICE);
  });

  it('signing in again on the same device keeps its databases', async () => {
    Object.entries({
      cinny_access_token: 'tok',
      cinny_device_id: 'OLD',
      cinny_user_id: ALICE,
      cinny_hs_base_url: 'https://one.example',
    }).forEach(([k, v]) => local.setItem(k, v));
    const m = await load();
    m.storeSession('again', 'OLD', ALICE, 'https://one.example');
    expect(m.getActiveSession()).toMatchObject({ accessToken: 'again', stores: 'default' });
    m.storeSession('other', 'NEW', ALICE, 'https://one.example');
    expect(m.getActiveSession()).toMatchObject({ deviceId: 'NEW', stores: 'own' });
  });
});
