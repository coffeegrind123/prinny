import { useEffect, useMemo, useState } from 'react';
import {
  ClientEvent,
  ClientEventHandlerMap,
  MatrixClient,
  User,
  UserEvent,
  UserEventHandlerMap,
} from 'matrix-js-sdk';
import { AccountDataEvent } from '../../types/matrix/accountData';
import { getChosenPresence, Presence, UserPresence, withChosenPresence } from '../utils/presence';
import { useMatrixClient } from './useMatrixClient';

export { Presence } from '../utils/presence';
export type { UserPresence } from '../utils/presence';

/**
 * The user's status message, from their newest presence event. Servers leave `status_msg` out
 * once it is cleared, and the SDK's `presenceStatusMsg` only ever takes a new non-empty value,
 * so it kept showing a cleared message.
 */
export const getPresenceStatus = (user: User): string | undefined => {
  const event = user.events.presence;
  if (!event) {
    return user.presenceStatusMsg || undefined;
  }
  const status = event.getContent().status_msg;
  return typeof status === 'string' && status !== '' ? status : undefined;
};

const getUserPresence = (user: User): UserPresence => ({
  presence: user.presence as Presence,
  status: getPresenceStatus(user),
  active: user.currentlyActive,
  lastActiveTs: user.getLastActiveTs(),
});

/** Someone's presence as it is shown: for yourself, the one you picked. */
const readPresence = (mx: MatrixClient, userId: string): UserPresence | undefined => {
  const user = userId ? mx.getUser(userId) : null;
  const reported = user ? getUserPresence(user) : undefined;
  return userId && userId === mx.getUserId()
    ? withChosenPresence(reported, getChosenPresence(mx))
    : reported;
};

// ── Shared presence subscription ────────────────────────────────────────────
//
// Presence events are re-emitted on the MatrixClient for every `User`, so a
// naive hook subscribes at the client level — correct, but it registered the
// three listeners (Presence / CurrentlyActive / LastPresenceTs) *per component
// instance*. A member drawer or nav list of N users therefore put 3N listeners
// on the client and tripped EventEmitter's max-listener warning (the default is
// 10; even a raised cap of 50 is exceeded by a 17-member room's 51 listeners).
//
// Instead we keep exactly ONE set of listeners on the client for the whole app
// and fan each event out to the per-user subscribers that care. Listener count
// is now constant (3, and one for your own choice) regardless of how many components observe presence.

type PresenceListener = (presence: UserPresence | undefined) => void;

const clientSubscribers = new WeakMap<MatrixClient, Map<string, Set<PresenceListener>>>();
const clientTeardown = new WeakMap<MatrixClient, () => void>();

const ensureClientListeners = (mx: MatrixClient) => {
  if (clientTeardown.has(mx)) return;

  const notify = (userId: string) => {
    const subs = clientSubscribers.get(mx)?.get(userId);
    if (!subs || subs.size === 0) return;
    const presence = readPresence(mx, userId);
    subs.forEach((cb) => cb(presence));
  };
  const onPresence: UserEventHandlerMap[UserEvent.Presence] = (_event, user) => notify(user.userId);
  const onAccountData: ClientEventHandlerMap[ClientEvent.AccountData] = (event) => {
    if (event.getType() === AccountDataEvent.PrinnyPresence) notify(mx.getSafeUserId());
  };

  mx.on(UserEvent.Presence, onPresence);
  mx.on(UserEvent.CurrentlyActive, onPresence);
  mx.on(UserEvent.LastPresenceTs, onPresence);
  mx.on(ClientEvent.AccountData, onAccountData);

  clientTeardown.set(mx, () => {
    mx.removeListener(UserEvent.Presence, onPresence);
    mx.removeListener(UserEvent.CurrentlyActive, onPresence);
    mx.removeListener(UserEvent.LastPresenceTs, onPresence);
    mx.removeListener(ClientEvent.AccountData, onAccountData);
  });
};

const subscribeUserPresence = (
  mx: MatrixClient,
  userId: string,
  cb: PresenceListener,
): (() => void) => {
  ensureClientListeners(mx);

  let map = clientSubscribers.get(mx);
  if (!map) {
    map = new Map();
    clientSubscribers.set(mx, map);
  }

  let set = map.get(userId);
  if (!set) {
    set = new Set();
    map.set(userId, set);
  }
  set.add(cb);

  return () => {
    const users = clientSubscribers.get(mx);
    const userSet = users?.get(userId);
    if (!users || !userSet) return;
    userSet.delete(cb);
    if (userSet.size === 0) users.delete(userId);

    // Nothing is watching presence anymore — drop the client listeners so a
    // replaced/logged-out client isn't retained and the next login starts clean.
    if (users.size === 0) {
      clientTeardown.get(mx)?.();
      clientTeardown.delete(mx);
    }
  };
};

export const useUserPresence = (userId: string): UserPresence | undefined => {
  const mx = useMatrixClient();

  const [presence, setPresence] = useState<UserPresence | undefined>(() =>
    readPresence(mx, userId),
  );

  useEffect(() => {
    if (!userId) {
      setPresence(undefined);
      return undefined;
    }

    // Sync immediately from whatever the store currently holds. The peer's
    // `User` object is created lazily (from the first presence EDU / membership),
    // so it may not have existed at first render; re-reading here also keeps the
    // badge correct when a single nav item is reused for a different room.
    setPresence(readPresence(mx, userId));

    return subscribeUserPresence(mx, userId, setPresence);
  }, [mx, userId]);

  return presence;
};

export const usePresenceLabel = (): Record<Presence, string> =>
  useMemo(
    () => ({
      [Presence.Online]: 'Active',
      [Presence.Unavailable]: 'Away',
      [Presence.Offline]: 'Offline',
    }),
    [],
  );
