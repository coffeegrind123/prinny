import { useCallback } from 'react';
import { useAtomValue } from 'jotai';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { AsyncState, useAsyncLoad } from '../../hooks/useAsyncCallback';
import { archiveDirect, archivedDirectsAtom, unarchiveDirect } from '../../state/archivedDirects';
import { allRoomsAtom } from '../../state/room-list/roomList';
import { useSelectedRooms } from '../../state/hooks/roomList';

/** The joined DMs that are archived. */
export const useArchivedDirectRooms = (): string[] => {
  const archived = useAtomValue(archivedDirectsAtom);
  return useSelectedRooms(
    allRoomsAtom,
    useCallback((roomId: string) => archived.has(roomId), [archived]),
  );
};

export type DirectArchiveToggle = {
  archived: boolean;
  /** The last request; it succeeds once the server has the tag, before the sync brings it back. */
  state: AsyncState<void, unknown>;
  toggle: () => void;
};

/** Archives the DM, or unarchives it. */
export const useDirectArchiveToggle = (roomId: string): DirectArchiveToggle => {
  const mx = useMatrixClient();
  const archived = useAtomValue(archivedDirectsAtom).has(roomId);
  const [state, toggle] = useAsyncLoad<void, unknown, []>(
    useCallback(
      () => (archived ? unarchiveDirect : archiveDirect)(mx, roomId),
      [mx, roomId, archived],
    ),
  );
  return { archived, state, toggle };
};
