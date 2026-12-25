import { createClient, MatrixClient } from 'matrix-js-sdk';
import {
  ACTIVE_ACCOUNT_KEY,
  activateAccount,
  activeAccountId,
  isAddingAccount,
  readSession,
  startAddingAccount,
  stopAddingAccount,
} from '../app/state/accounts';
import { OAuthTokens, storeSession } from '../app/state/sessions';
import { getOriginBaseUrl } from '../app/pages/pathUtils';
import { clearPushSession } from '../app/utils/mobile-push';
import { settleWithin } from '../app/utils/settleWithin';
import { settleTokenRefresh } from './oauthTokens';
import { removeActivePusher } from './pushers';

const DISCARD_SESSION_TIMEOUT_MS = 5000;

/** Load the app afresh at its start: the open room belongs to the account being left. */
export const restartApp = (): void => {
  window.history.replaceState(null, '', getOriginBaseUrl());
  window.location.reload();
};

const leaveAccount = async (mx?: MatrixClient): Promise<void> => {
  const userId = activeAccountId();
  if (mx) {
    await removeActivePusher(mx);
    mx.stopClient();
  }
  if (userId) await settleTokenRefresh(userId);
  await clearPushSession();
};

/**
 * Open another account in this tab; the other tabs follow (`followActiveAccount`). `mx` is the
 * running client, if it got that far. False when the account can no longer be opened.
 */
export const switchAccount = async (userId: string, mx?: MatrixClient): Promise<boolean> => {
  const session = readSession(userId);
  if (!session || session.signedOut) return false;
  await leaveAccount(mx);
  if (!activateAccount(userId)) return false;
  restartApp();
  return true;
};

/** Show the sign-in pages in this tab, for a new account. */
export const addAccount = async (): Promise<void> => {
  const userId = activeAccountId();
  if (userId) await settleTokenRefresh(userId);
  startAddingAccount();
  restartApp();
};

/** Show the sign-in page for an account whose session the server ended. */
export const signInAgain = async (userId: string): Promise<void> => {
  const active = activeAccountId();
  if (active) await settleTokenRefresh(active);
  startAddingAccount(userId);
  restartApp();
};

export const cancelAddAccount = (): void => {
  stopAddingAccount();
  restartApp();
};

/**
 * Store what a sign-in returned and make it the active account. True when the app was sent to
 * reload, and the caller has nothing left to do.
 *
 * An account that is already here keeps its device: replacing it would delete encryption keys that
 * may exist nowhere else. The new device is signed out again and the account just opens.
 */
export const completeSignIn = async (
  accessToken: string,
  deviceId: string,
  userId: string,
  baseUrl: string,
  oauth?: OAuthTokens,
): Promise<boolean> => {
  const earlier = readSession(userId);
  if (earlier && !earlier.signedOut && earlier.deviceId !== deviceId) {
    await settleWithin(
      createClient({
        baseUrl,
        accessToken,
        refreshToken: oauth?.refreshToken,
        oauthClientId: oauth?.clientId,
      }).logout(),
      DISCARD_SESSION_TIMEOUT_MS,
    );
    stopAddingAccount();
    activateAccount(userId);
    restartApp();
    return true;
  }
  storeSession(accessToken, deviceId, userId, baseUrl, oauth);
  return false;
};

/**
 * Reload when another tab switches, signs in or logs out, so that every tab shows the same
 * account. A tab on the sign-in pages for another account is left alone.
 */
export const followActiveAccount = (): void => {
  window.addEventListener('storage', (evt) => {
    // A null key is `localStorage.clear()`: the last account logged out.
    if (evt.key !== ACTIVE_ACCOUNT_KEY && evt.key !== null) return;
    if (isAddingAccount() && evt.key !== null) return;
    const userId = activeAccountId();
    if ((evt.newValue ?? undefined) === userId) return;
    (userId ? settleTokenRefresh(userId) : Promise.resolve()).then(() => restartApp());
  });
};
