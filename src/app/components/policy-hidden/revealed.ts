import { accountStorage } from '../../state/accounts';

/**
 * Messages hidden by a policy list that the user chose to show, remembered across reloads (as
 * Element does with one localStorage key per event). Kept in one key, newest last, capped, so
 * years of "Show" clicks cannot pile up keys.
 */
export const POLICY_REVEALED_KEY = 'app.prinny.policyRevealed';
export const POLICY_REVEALED_LIMIT = 500;

const entryKey = (roomId: string, eventId: string) => `${roomId}|${eventId}`;

const readAll = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(accountStorage.getItem(POLICY_REVEALED_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
};

export const isPolicyRevealed = (roomId: string, eventId: string): boolean =>
  readAll().includes(entryKey(roomId, eventId));

export const revealPolicyHidden = (roomId: string, eventId: string): void => {
  const key = entryKey(roomId, eventId);
  const next = [...readAll().filter((item) => item !== key), key].slice(-POLICY_REVEALED_LIMIT);
  try {
    accountStorage.setItem(POLICY_REVEALED_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the message stays shown for this session only.
  }
};
