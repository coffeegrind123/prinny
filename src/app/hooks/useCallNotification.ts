import { useEffect, useRef, useState } from 'react';
import {
  CallNotification,
  dismissCallNotification,
  onCallAction,
  showCallNotification,
} from '../utils/call-notification';
import { isNotificationPermissionGrantedSync } from '../utils/desktop-notifications';
import { isAndroid } from '../utils/platform';

/**
 * How long the page has to be on screen before its dialog takes over. Behind a
 * lock screen Android can show the page for a moment.
 */
const ON_SCREEN_MS = 500;

const whenVisible = (callback: () => void): (() => void) => {
  const check = () => {
    if (document.visibilityState === 'hidden') return;
    document.removeEventListener('visibilitychange', check);
    callback();
  };
  document.addEventListener('visibilitychange', check);
  check();
  return () => document.removeEventListener('visibilitychange', check);
};

/**
 * On Android, rings with a system notification while the page is not on screen.
 * Pass undefined for a call that should not. Returns whether it is up, in which
 * case the page has to keep quiet.
 */
export const useCallNotification = (
  call: CallNotification | undefined,
  onAnswer: () => void,
  onDecline: () => void,
): boolean => {
  const [shown, setShown] = useState(false);
  const latest = useRef({ call, onAnswer, onDecline });
  latest.current = { call, onAnswer, onDecline };

  const eventId = call?.eventId;
  const silent = call?.silent;

  useEffect(() => {
    if (!eventId) return undefined;
    let over = false;
    let started = false;
    let timer: number | undefined;
    let stopWaiting: (() => void) | undefined;
    let stopListening: (() => void) | undefined;

    const isWanted = () => !over && document.visibilityState === 'hidden';
    const update = async () => {
      window.clearTimeout(timer);
      if (document.visibilityState !== 'hidden') {
        timer = window.setTimeout(() => {
          dismissCallNotification();
          setShown(false);
        }, ON_SCREEN_MS);
        return;
      }
      const current = latest.current.call;
      if (!current || !isNotificationPermissionGrantedSync()) return;
      const up = await showCallNotification(current, isWanted);
      if (up && !over) setShown(true);
    };

    isAndroid().then((android) => {
      if (!android || over) return;
      started = true;
      stopListening = onCallAction((pressed) => {
        if (over || pressed.eventId !== eventId) return;
        if (pressed.action === 'decline') {
          latest.current.onDecline();
          return;
        }
        // Android gives the microphone only to an app that is on screen.
        stopWaiting?.();
        stopWaiting = whenVisible(() => latest.current.onAnswer());
      });
      document.addEventListener('visibilitychange', update);
      update();
    });

    return () => {
      over = true;
      window.clearTimeout(timer);
      stopWaiting?.();
      stopListening?.();
      document.removeEventListener('visibilitychange', update);
      if (started) dismissCallNotification();
      setShown(false);
    };
  }, [eventId, silent]);

  return shown;
};
