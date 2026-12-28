import { useEffect } from 'react';
import { IContent, MatrixEvent, MatrixEventEvent, Room } from 'matrix-js-sdk';

/**
 * Calls `onDecrypted` after messages in this room that `canRun` (links, pictures) have
 * decrypted, at most once per frame. A message re-renders itself when it decrypts, but the
 * timeline, which decides what is grouped, only knew it as an encrypted event.
 */
export const useDecryptedRunContent = (
  room: Room,
  canRun: (content: IContent) => boolean,
  onDecrypted: () => void,
) => {
  useEffect(() => {
    const { client } = room;
    let frame: number | undefined;
    const handleDecrypted = (event: MatrixEvent) => {
      if (event.getRoomId() !== room.roomId || frame !== undefined) return;
      if (!canRun(event.getContent())) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        onDecrypted();
      });
    };

    client.on(MatrixEventEvent.Decrypted, handleDecrypted);
    return () => {
      client.removeListener(MatrixEventEvent.Decrypted, handleDecrypted);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [room, canRun, onDecrypted]);
};
