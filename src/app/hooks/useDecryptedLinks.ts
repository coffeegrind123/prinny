import { useEffect } from 'react';
import { MatrixEvent, MatrixEventEvent, Room } from 'matrix-js-sdk';

/**
 * Calls `onLinks` after messages with links in this room have decrypted, at
 * most once per frame. A message re-renders itself when it decrypts, but the
 * timeline, which decides what is grouped, only knew it as an encrypted event.
 */
export const useDecryptedLinks = (room: Room, enabled: boolean, onLinks: () => void) => {
  useEffect(() => {
    if (!enabled) return undefined;
    const { client } = room;
    let frame: number | undefined;
    const handleDecrypted = (event: MatrixEvent) => {
      if (event.getRoomId() !== room.roomId || frame !== undefined) return;
      const { body } = event.getContent();
      if (typeof body !== 'string' || !/https?:/.test(body)) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        onLinks();
      });
    };

    client.on(MatrixEventEvent.Decrypted, handleDecrypted);
    return () => {
      client.removeListener(MatrixEventEvent.Decrypted, handleDecrypted);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [room, enabled, onLinks]);
};
