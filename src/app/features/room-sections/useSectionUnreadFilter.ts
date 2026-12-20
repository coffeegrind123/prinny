import { useCallback } from 'react';
import { useAtomValue } from 'jotai';
import { useSetting } from '../../state/hooks/settings';
import { settingsAtom } from '../../state/settings';
import { mDirectAtom } from '../../state/mDirectList';

/**
 * The unread filters as they apply to sections in a Home, Rooms or Direct view: a section
 * holds rooms and chats alike, so each room follows the filter of the list it came from.
 */
export const useSectionUnreadFilter = (showRooms: boolean, showDirects: boolean) => {
  const [unreadRoomsOnly] = useSetting(settingsAtom, 'unreadRoomsOnly');
  const [unreadDirectsOnly] = useSetting(settingsAtom, 'unreadDirectsOnly');
  const mDirects = useAtomValue(mDirectAtom);

  const roomsFiltered = showRooms && unreadRoomsOnly;
  const directsFiltered = showDirects && unreadDirectsOnly;

  const hideRead = useCallback(
    (roomId: string) => (mDirects.has(roomId) ? directsFiltered : roomsFiltered),
    [mDirects, roomsFiltered, directsFiltered],
  );

  return { hideRead, filterActive: roomsFiltered || directsFiltered };
};
