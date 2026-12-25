import { addPluginListener, invoke } from '@tauri-apps/api/core';
import { resolveTauriIconPath } from './desktop-notifications';
import { isAndroid } from './platform';
import { stripUnsafeTextChars } from './unsafeText';

/**
 * The ringing notification of an incoming call. Android only: it is for the
 * page behind another app or a locked screen (CallNotification.kt).
 */
export type CallNotification = {
  eventId: string;
  roomId: string;
  name: string;
  video: boolean;
  silent: boolean;
  expiresAt: number;
  /** With an access token where the server wants one for media. */
  icon?: { url: string; accessToken?: string; homeserver: string };
};

export type CallAction = { eventId: string; action: 'answer' | 'decline' };

/** Who calls, and where unless it is a direct chat. */
export const callerLabel = (sender: string, roomName?: string): string =>
  stripUnsafeTextChars(roomName ? `${sender} (${roomName})` : sender);

/** A ring should not wait for a slow picture. */
const ICON_WAIT_MS = 1500;

// One at a time, in order: a late `show` would otherwise ring on after its `dismiss`.
let queue: Promise<unknown> = Promise.resolve();
const inOrder = <T>(task: () => Promise<T>): Promise<T> => {
  const result = queue.then(task);
  queue = result.catch(() => undefined);
  return result;
};

const iconPath = async (icon: CallNotification['icon']): Promise<string | undefined> => {
  if (!icon) return undefined;
  return Promise.race([
    resolveTauriIconPath(
      icon.url,
      icon.accessToken ? `Bearer ${icon.accessToken}` : undefined,
      icon.homeserver,
    ),
    new Promise<undefined>((resolve) => {
      setTimeout(() => resolve(undefined), ICON_WAIT_MS);
    }),
  ]);
};

/** Resolves to whether it is up; `isWanted` is asked again when its turn comes. */
export const showCallNotification = (
  { icon, expiresAt, ...call }: CallNotification,
  isWanted: () => boolean,
): Promise<boolean> =>
  inOrder(async () => {
    if (!isWanted()) return false;
    const path = await iconPath(icon);
    const timeoutMs = expiresAt - Date.now();
    if (!isWanted() || timeoutMs <= 0) return false;
    try {
      await invoke('plugin:message-notification|show_call', {
        ...call,
        timeoutMs,
        iconPath: path,
      });
      return true;
    } catch (err) {
      console.error('[call] no ringing notification:', err);
      return false;
    }
  });

export const dismissCallNotification = (): Promise<void> =>
  inOrder(async () => {
    try {
      await invoke('plugin:message-notification|dismiss_call');
    } catch (err) {
      console.error('[call] the ringing notification stays:', err);
    }
  });

/** How a call rings while Prinny is closed and only a push tells of it. */
export const setCallPreferences = async (preferences: {
  silent: boolean;
  hideCaller: boolean;
}): Promise<void> => {
  if (!(await isAndroid())) return;
  try {
    await invoke('plugin:message-notification|set_call_preferences', preferences);
  } catch (err) {
    console.error('[call] pushed calls ring with older settings:', err);
  }
};

export type AnsweredCall = { eventId: string; roomId: string; video: boolean };

/**
 * Calls answered from a push, for which this page may only just have started. Each is passed on
 * once. Returns the unsubscribe.
 */
export const onAnsweredCall = (callback: (call: AnsweredCall) => void): (() => void) => {
  let stopped = false;
  let stopListening: (() => void) | undefined;
  const take = async () => {
    if (stopped) return;
    const call = await invoke<Partial<AnsweredCall>>(
      'plugin:message-notification|take_answered_call',
    );
    if (call.roomId) callback(call as AnsweredCall);
  };

  const start = async () => {
    if (!(await isAndroid())) return;
    const listener = await addPluginListener('message-notification', 'call-answered', () => {
      take().catch((err) => console.error('[call] could not take the answered call:', err));
    });
    stopListening = () => listener.unregister();
    if (stopped) stopListening();
    await take();
  };
  start().catch((err) => console.error('[call] answers from a push are lost:', err));

  return () => {
    stopped = true;
    stopListening?.();
  };
};

/** Listens for its buttons; returns the unsubscribe. */
export const onCallAction = (callback: (action: CallAction) => void): (() => void) => {
  const listener = addPluginListener<CallAction>('message-notification', 'call-action', callback);
  listener.catch((err) => console.error('[call] no notification buttons:', err));
  return () => {
    listener.then((l) => l.unregister()).catch(() => undefined);
  };
};
