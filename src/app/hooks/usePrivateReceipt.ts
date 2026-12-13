import { useCallback } from 'react';
import { useAtomValue, useStore } from 'jotai';
import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';
import { roomToParentsAtom } from '../state/room/roomToParents';
import {
  getPrivateReceiptSpaces,
  isReceiptPrivate,
  usePrivateReceiptSpaces,
} from '../state/privateReceiptSpaces';
import { useMatrixClient } from './useMatrixClient';

/** Whether read receipts for a room go out as private, per the global setting and its spaces. */
export const usePrivateReceipt = (): ((roomId: string) => boolean) => {
  const [hideReadReceipts] = useSetting(settingsAtom, 'hideReadReceipts');
  const privateSpaces = usePrivateReceiptSpaces();
  const roomToParents = useAtomValue(roomToParentsAtom);

  return useCallback(
    (roomId: string) => isReceiptPrivate(roomId, hideReadReceipts, privateSpaces, roomToParents),
    [hideReadReceipts, privateSpaces, roomToParents],
  );
};

/**
 * The same answer as `usePrivateReceipt`, read when called instead of subscribed to: for
 * components rendered once per message, which only need it in a click handler.
 */
export const usePrivateReceiptOnDemand = (): ((roomId: string) => boolean) => {
  const mx = useMatrixClient();
  const store = useStore();

  return useCallback(
    (roomId: string) =>
      isReceiptPrivate(
        roomId,
        store.get(settingsAtom).hideReadReceipts,
        getPrivateReceiptSpaces(mx),
        store.get(roomToParentsAtom),
      ),
    [mx, store],
  );
};
