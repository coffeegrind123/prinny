import { accountDatabases, getAccounts, PENDING_DELETES_KEY } from '../app/state/accounts';

/**
 * Deleting an account's databases, to the end.
 *
 * One try is not enough. A connection that is still open blocks a delete (another tab's, or this
 * page's own), and the reload that follows a logout closes the connection but also drops the
 * waiting delete. And a client still starting behind an error screen creates its databases again.
 * Either way the encryption keys of a logged-out account stayed on disk. So the names are written
 * down, and the next load deletes them once more before it opens anything.
 */
const readPending = (): string[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PENDING_DELETES_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((name) => typeof name === 'string') : [];
  } catch {
    return [];
  }
};

const writePending = (names: string[]): void => {
  try {
    if (names.length === 0) localStorage.removeItem(PENDING_DELETES_KEY);
    else localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(names));
  } catch {
    // Storage blocked: the delete itself was still asked for.
  }
};

const deleteDatabase = (name: string): Promise<boolean> =>
  new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve(true);
    req.onerror = () => resolve(false);
    // Don't wait for the connection to close: the reload that follows is what closes it.
    req.onblocked = () => resolve(false);
  });

/** Delete the databases now, and once more on the next load. */
export const deleteDatabases = async (names: string[]): Promise<void> => {
  writePending([...new Set([...readPending(), ...names])]);
  await Promise.all(names.map(deleteDatabase));
};

/** Finish what the last page began. Call before a client opens its databases. */
export const finishDatabaseDeletes = async (): Promise<void> => {
  const pending = readPending();
  if (pending.length === 0) return;
  const inUse = new Set(getAccounts().flatMap((account) => accountDatabases(account).all));
  const names = pending.filter((name) => !inUse.has(name));
  const done = await Promise.all(names.map(deleteDatabase));
  writePending(names.filter((_, i) => !done[i]));
};
