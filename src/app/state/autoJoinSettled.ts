import { AccountDataEvent } from '../../types/matrix/accountData';
import { createRoomMarks } from './roomMarks';

/**
 * Rooms space auto-join has dealt with: it joined them, or found them joined. A settled room the
 * user is not in was left, on this client or another, and auto-join leaves it alone; the
 * left-rooms marks only know leaves made in Prinny, so a room left in Element was joined back.
 */
const settledMarks = createRoomMarks(AccountDataEvent.PrinnyAutoJoinSettled);

export const markAutoJoinSettled = settledMarks.mark;
export const useAutoJoinSettled = settledMarks.useMarks;
