import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatrixClient } from 'matrix-js-sdk';

const removePusher = vi.fn();
const createClient = vi.fn((_opts: unknown) => ({ removePusher }));
vi.mock('matrix-js-sdk', () => ({ createClient: (opts: unknown) => createClient(opts) }));

const ALICE = '@alice:one.example';
const BOB = '@bob:two.example';
let local: Map<string, string>;

const load = async (active: string) => {
  local.set('prinny.activeAccount', active);
  vi.resetModules();
  return { ...(await import('./pushers')), ...(await import('../app/state/accounts')) };
};

beforeEach(async () => {
  local = new Map();
  removePusher.mockReset().mockResolvedValue({});
  createClient.mockClear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => local.get(k) ?? null,
    setItem: (k: string, v: string) => void local.set(k, v),
    removeItem: (k: string) => void local.delete(k),
    key: (i: number) => [...local.keys()][i] ?? null,
    get length() {
      return local.size;
    },
  });
  const { writeSession } = await load(ALICE);
  [ALICE, BOB].forEach((userId) =>
    writeSession({
      userId,
      deviceId: 'D',
      baseUrl: `https://${userId.split(':')[1]}`,
      accessToken: `token of ${userId}`,
      stores: 'own',
    }),
  );
});

describe('the pusher of an account that is not running', () => {
  it('is taken down with that account’s own token', async () => {
    (await load(ALICE)).notePusher('app', 'endpoint');
    await (await load(BOB)).removeInactivePushers();

    expect(createClient).toHaveBeenCalledWith({
      baseUrl: 'https://one.example',
      accessToken: `token of ${ALICE}`,
    });
    expect(removePusher).toHaveBeenCalledExactlyOnceWith('endpoint', 'app');

    await (await load(BOB)).removeInactivePushers();
    expect(removePusher).toHaveBeenCalledTimes(1);
  });

  it('is tried again after a failure', async () => {
    (await load(ALICE)).notePusher('app', 'endpoint');
    removePusher.mockRejectedValueOnce(new Error('offline'));
    await (await load(BOB)).removeInactivePushers();
    await (await load(BOB)).removeInactivePushers();
    expect(removePusher).toHaveBeenCalledTimes(2);
  });

  it('leaves the running account’s alone', async () => {
    const alice = await load(ALICE);
    alice.notePusher('app', 'endpoint');
    await alice.removeInactivePushers();
    expect(removePusher).not.toHaveBeenCalled();

    const mx = { getSafeUserId: () => ALICE, removePusher } as unknown as MatrixClient;
    await alice.removeActivePusher(mx);
    expect(removePusher).toHaveBeenCalledExactlyOnceWith('endpoint', 'app');
  });
});
