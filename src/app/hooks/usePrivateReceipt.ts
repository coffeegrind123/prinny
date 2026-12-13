import { useCallback } from 'react';
import { useAtomValue } from 'jotai';
import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';
import { roomToParentsAtom } from '../state/room/roomToParents';
import { isReceiptPrivate, usePrivateReceiptSpaces } from '../state/privateReceiptSpaces';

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
