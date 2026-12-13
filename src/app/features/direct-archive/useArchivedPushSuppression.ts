import { useEffect } from 'react';
import { useAtomValue } from 'jotai';
import { archivedDirectsAtom } from '../../state/archivedDirects';
import { setAndroidSuppressedRooms } from '../../utils/desktop-notifications';

/**
 * Keeps the Android push receiver's list of rooms not to notify about equal to
 * the archived DMs. In-app and desktop notifications read the atom directly;
 * this covers pushes that arrive while the app is in the background.
 */
export const useArchivedPushSuppression = (): void => {
  const archived = useAtomValue(archivedDirectsAtom);

  useEffect(() => {
    setAndroidSuppressedRooms(Array.from(archived));
  }, [archived]);
};
