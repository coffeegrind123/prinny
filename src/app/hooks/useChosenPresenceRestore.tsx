import { useEffect, useRef } from 'react';
import { MatrixEvent, Room, RoomEvent, User, UserEvent } from 'matrix-js-sdk';
import {
  applyOwnPresence,
  cacheChosenPresence,
  getCachedChosenPresence,
  sendPresence,
  useChosenPresence,
} from '../state/ownPresence';
import { useMatrixClient } from './useMatrixClient';
import { Presence } from './useUserPresence';

/** Long enough for the read receipt that follows a message to be counted in. */
const AWAY_SETTLE_MS = 1500;
/** Synapse takes one presence update in ten seconds. */
const AWAY_MIN_GAP_MS = 11_000;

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

  // Matrix has no "away" that a person sets, only `unavailable`, which means idle. Synapse puts it
  // back to online on every sign of life: a message sent, a room read, typing. So Away is said
  // again after those.
  useEffect(() => {
    if (chosen !== Presence.Unavailable) return undefined;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastSent = 0;
    const sayAgain = () => {
      if (timer) return;
      timer = setTimeout(
        () => {
          timer = undefined;
          lastSent = Date.now();
          sendPresence(mx, Presence.Unavailable).catch(() => undefined);
        },
        Math.max(AWAY_SETTLE_MS, lastSent + AWAY_MIN_GAP_MS - Date.now()),
      );
    };

    const onSent = (_event: MatrixEvent, _room: Room, _oldId?: string, oldStatus?: unknown) => {
      if (oldStatus) sayAgain();
    };
    const onReceipt = (event: MatrixEvent) => {
      const userId = mx.getSafeUserId();
      const receipts = Object.values(event.getContent<Record<string, Record<string, object>>>());
      if (receipts.some((byType) => Object.values(byType).some((users) => userId in users))) {
        sayAgain();
      }
    };
    const onPresence = (_event: MatrixEvent | undefined, user: User) => {
      if (user.userId === mx.getUserId() && user.presence === Presence.Online) sayAgain();
    };
    mx.on(RoomEvent.LocalEchoUpdated, onSent);
    mx.on(RoomEvent.Receipt, onReceipt);
    mx.on(UserEvent.Presence, onPresence);
    mx.on(UserEvent.LastPresenceTs, onPresence);
    return () => {
      clearTimeout(timer);
      mx.removeListener(RoomEvent.LocalEchoUpdated, onSent);
      mx.removeListener(RoomEvent.Receipt, onReceipt);
      mx.removeListener(UserEvent.Presence, onPresence);
      mx.removeListener(UserEvent.LastPresenceTs, onPresence);
    };
  }, [mx, chosen]);

  return null;
}
