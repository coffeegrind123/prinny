import { MatrixClient } from 'matrix-js-sdk';
import { AccountDataEvent } from '../../types/matrix/accountData';
import { getAccountData } from './room';

export enum Presence {
  Online = 'online',
  Unavailable = 'unavailable',
  Offline = 'offline',
}

export type UserPresence = {
  presence: Presence;
  status?: string;
  active: boolean;
  lastActiveTs?: number;
};

const PRESENCE_VALUES: readonly unknown[] = Object.values(Presence);
export const isPresence = (value: unknown): value is Presence => PRESENCE_VALUES.includes(value);

/** The presence you picked, kept in account data; online when you picked none. */
export const getChosenPresence = (mx: MatrixClient): Presence => {
  const chosen = getAccountData(mx, AccountDataEvent.PrinnyPresence)?.getContent()?.presence;
  return isPresence(chosen) ? chosen : Presence.Online;
};

/**
 * Your own presence, to show to you: the one you picked, at once. The server does not always
 * report it back (the sync that carries the change can swallow it), takes only one change in ten
 * seconds, and reports online for as long as any other device of yours is.
 */
export const withChosenPresence = (
  reported: UserPresence | undefined,
  chosen: Presence,
): UserPresence | undefined => {
  // A report from never (0) is no report. Online without one says nothing: the server may keep
  // presence to itself.
  const lastActiveTs = reported?.lastActiveTs || undefined;
  if (lastActiveTs ? reported?.presence === chosen : chosen === Presence.Online) {
    return reported;
  }
  return { ...reported, active: chosen === Presence.Online, presence: chosen, lastActiveTs };
};
