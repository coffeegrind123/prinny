import {
  activeAccountId,
  readSession,
  setActiveAccount,
  StoredSession,
  writeSession,
} from './accounts';

export type Session = StoredSession;

/**
 * The refresh half of an OAuth-native session. A compat or password session has none, and its
 * access token never changes; an OAuth one rotates both tokens on every refresh.
 */
export type OAuthTokens = {
  clientId: string;
  refreshToken: string;
};

/** The session this tab runs; undefined on the sign-in pages. */
export const getActiveSession = (): Session | undefined => {
  const userId = activeAccountId();
  const session = userId ? readSession(userId) : undefined;
  if (!session || session.signedOut) return undefined;
  // A refresh token is only usable with the client ID it was issued to.
  if (session.refreshToken && session.oauthClientId) return session;
  return { ...session, refreshToken: undefined, oauthClientId: undefined };
};

/**
 * Store the session of a sign-in and make it the active one. Without `oauth` it is a compat
 * session, and any refresh token left by an earlier OAuth session is removed: a soft-logout
 * sign-in replaces the tokens of the same device. That device also keeps its databases.
 */
export const storeSession = (
  accessToken: string,
  deviceId: string,
  userId: string,
  baseUrl: string,
  oauth?: OAuthTokens,
): void => {
  const earlier = readSession(userId);
  writeSession({
    baseUrl,
    userId,
    deviceId,
    accessToken,
    refreshToken: oauth?.refreshToken,
    oauthClientId: oauth?.clientId,
    stores: earlier?.deviceId === deviceId ? earlier.stores : 'own',
  });
  setActiveAccount(userId);
};

/** Store rotated OAuth tokens. The client ID and the rest of the session stay as they are. */
export const setStoredTokens = (userId: string, accessToken: string, refreshToken?: string) => {
  const session = readSession(userId);
  // Logged out while the refresh was on its way.
  if (!session || session.signedOut) return;
  writeSession({ ...session, accessToken, refreshToken: refreshToken ?? session.refreshToken });
};

export const getStoredTokens = (
  userId: string,
): { accessToken?: string; refreshToken?: string } => {
  const { accessToken, refreshToken } = readSession(userId) ?? {};
  return { accessToken, refreshToken };
};
