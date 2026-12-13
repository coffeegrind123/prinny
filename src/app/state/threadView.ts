import { atom } from 'jotai';

export type ThreadViewState = {
  roomId: string;
  /** The open thread. Absent: the room's thread list is open instead. */
  rootId?: string;
  /** The thread was opened from the list, so its view offers Back to it. */
  fromList?: boolean;
};

/**
 * The thread, or the room's thread list, currently open in the side panel.
 *
 * Holds the room id as well as the root so that switching rooms closes a thread
 * belonging to the room you just left, rather than showing it over the new one.
 */
export const threadViewAtom = atom<ThreadViewState | undefined>(undefined);
