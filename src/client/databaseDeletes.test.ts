import { beforeEach, describe, expect, it, vi } from 'vitest';

let local: Map<string, string>;
let blocked: Set<string>;
let deleted: string[];

const load = async () => {
  vi.resetModules();
  return {
    ...(await import('./databaseDeletes')),
    ...(await import('../app/state/accounts')),
  };
};

beforeEach(() => {
  local = new Map();
  blocked = new Set();
  deleted = [];
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => local.get(k) ?? null,
    setItem: (k: string, v: string) => void local.set(k, v),
    removeItem: (k: string) => void local.delete(k),
    clear: () => local.clear(),
    key: (i: number) => [...local.keys()][i] ?? null,
    get length() {
      return local.size;
    },
  });
  vi.stubGlobal('indexedDB', {
    deleteDatabase: (name: string) => {
      const req: Record<string, () => void> = {};
      queueMicrotask(() => {
        if (blocked.has(name)) {
          req.onblocked();
          return;
        }
        deleted.push(name);
        req.onsuccess();
      });
      return req;
    },
  });
});

describe('deleting databases', () => {
  it('finishes on the next load what an open connection blocked', async () => {
    blocked.add('b');
    const m = await load();
    await m.deleteDatabases(['a', 'b']);
    expect(deleted).toEqual(['a']);

    blocked.clear();
    await (await load()).finishDatabaseDeletes();
    // 'a' too: a client still starting could have created it again.
    expect(deleted).toEqual(['a', 'a', 'b']);
    await (await load()).finishDatabaseDeletes();
    expect(deleted).toEqual(['a', 'a', 'b']);
  });

  it('remembers them through the wipe that ends the last account', async () => {
    blocked.add('b');
    const m = await load();
    await m.deleteDatabases(['b']);
    m.wipeDevice();
    blocked.clear();
    await (await load()).finishDatabaseDeletes();
    expect(deleted).toEqual(['b']);
  });

  it('never deletes the database of an account that is signed in', async () => {
    blocked.add('b');
    const m = await load();
    m.writeSession({
      userId: '@alice:one.example',
      deviceId: 'D',
      baseUrl: 'https://one.example',
      accessToken: 't',
      stores: 'own',
    });
    const [mine] = m.accountDatabases(m.getAccounts()[0]).all;
    blocked.add(mine);
    await m.deleteDatabases(['b', mine]);
    blocked.clear();
    await (await load()).finishDatabaseDeletes();
    expect(deleted).toEqual(['b']);
  });
});
