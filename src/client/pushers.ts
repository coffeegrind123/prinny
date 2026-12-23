import { createClient, MatrixClient } from 'matrix-js-sdk';
import { accountStorage, getOtherAccounts, storageOf } from '../app/state/accounts';
import { settleWithin } from '../app/utils/settleWithin';

/**
 * Only the active account notifies this device: a push for another one would open a room the app
 * cannot show. So each account notes the pusher it registered, and the note is taken down with
 * the pusher when the account stops being the active one. A removal that fails (offline) leaves
 * the note, and the next start tries again.
 */
const PUSHER_KEY = 'prinny.pusher';
const REMOVE_TIMEOUT_MS = 2000;

type Pusher = { appId: string; pushkey: string };

export const notePusher = (appId: string, pushkey: string): void => {
  try {
    accountStorage.setItem(PUSHER_KEY, JSON.stringify({ appId, pushkey }));
  } catch {
    // Storage full: the server replaces the pusher when an account it also serves registers one.
  }
};

const readPusher = (userId: string): Pusher | undefined => {
  try {
    const value = JSON.parse(storageOf(userId).getItem(PUSHER_KEY) ?? 'null') as Partial<Pusher>;
    return typeof value?.appId === 'string' && typeof value.pushkey === 'string'
      ? { appId: value.appId, pushkey: value.pushkey }
      : undefined;
  } catch {
    return undefined;
  }
};

const removeNotedPusher = async (mx: MatrixClient, userId: string): Promise<void> => {
  const pusher = readPusher(userId);
  if (!pusher) return;
  await mx.removePusher(pusher.pushkey, pusher.appId);
  storageOf(userId).removeItem(PUSHER_KEY);
};

/** Before switching away from the running account. Waits briefly and never throws. */
export const removeActivePusher = async (mx: MatrixClient): Promise<void> => {
  await settleWithin(removeNotedPusher(mx, mx.getSafeUserId()), REMOVE_TIMEOUT_MS);
};

/** Take down what the accounts that are not running left behind. */
export const removeInactivePushers = async (): Promise<void> => {
  await Promise.all(
    getOtherAccounts().map(({ userId, baseUrl, accessToken }) =>
      removeNotedPusher(createClient({ baseUrl, accessToken }), userId).catch((err) => {
        console.warn('[push] could not remove the pusher of an inactive account:', err);
      }),
    ),
  );
};
