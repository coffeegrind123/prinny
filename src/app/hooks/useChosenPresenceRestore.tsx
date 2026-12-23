import { useEffect, useRef } from 'react';
import {
  applyOwnPresence,
  cacheChosenPresence,
  getCachedChosenPresence,
  useChosenPresence,
} from '../state/ownPresence';
import { useMatrixClient } from './useMatrixClient';
import { Presence } from './useUserPresence';

/**
 * Keeps this device on the presence picked in the profile card. On start the sync loop would
 * otherwise mark the user online again; later on, a choice made on another device arrives as
 * account data.
 */
export function ChosenPresenceRestore() {
  const mx = useMatrixClient();
  const chosen = useChosenPresence();
  const started = useRef(false);

  useEffect(() => {
    // The device's copy is what the sync loop runs on: the start took it from there, and the
    // picker updates it before the account data comes back.
    const running = getCachedChosenPresence();
    const starting = !started.current;
    started.current = true;
    cacheChosenPresence(chosen);

    if (chosen !== running || (starting && chosen !== Presence.Online)) {
      applyOwnPresence(mx, chosen).catch(() => undefined);
    }
  }, [mx, chosen]);

  return null;
}
