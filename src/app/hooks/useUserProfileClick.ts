import { MouseEventHandler, useCallback } from 'react';
import { useOpenUserRoomProfile } from '../state/hooks/userRoomProfile';
import { useSpaceOptionally } from './useSpace';

/**
 * Opens the card of the person a control stands for, beside that control. The
 * control names them in `data-user-id`, so one handler serves a whole list.
 */
export const useUserProfileClick = (roomId: string): MouseEventHandler<HTMLButtonElement> => {
  const openProfile = useOpenUserRoomProfile();
  const spaceId = useSpaceOptionally()?.roomId;

  return useCallback(
    (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      const userId = evt.currentTarget.getAttribute('data-user-id');
      if (!userId) {
        console.warn('Button should have "data-user-id" attribute!');
        return;
      }
      openProfile(roomId, spaceId, userId, evt.currentTarget.getBoundingClientRect());
    },
    [roomId, spaceId, openProfile],
  );
};
