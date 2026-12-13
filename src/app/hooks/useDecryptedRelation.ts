import { useEffect } from 'react';
import { MatrixEvent, MatrixEventEvent, Room } from 'matrix-js-sdk';

/**
 * Aggregates a just-decrypted relation (reaction, edit) onto its loaded target, resolving true
 * once it is in place. The SDK aggregates it too, but only after every earlier `Decrypted`
 * listener, the client's included, has run; awaiting our own call (the SDK dedups by event id)
 * is how a caller knows when a re-render will show it.
 */
export const aggregateDecryptedRelation = async (
  room: Room,
  event: MatrixEvent,
): Promise<boolean> => {
  if (event.getRoomId() !== room.roomId || event.isDecryptionFailure()) {
    return false;
  }
  const targetId = event.getRelation()?.event_id;
  const target = targetId ? room.findEventById(targetId) : undefined;
  if (!target) {
    return false;
  }

  const timelineSet = room.getUnfilteredTimelineSet();
  await timelineSet.relations.aggregateChildEvent(event, timelineSet, target);
  return true;
};

/**
 * Calls `onAggregated` when an encrypted relation in this room has decrypted and been
 * aggregated. Its timeline event fired while it was still encrypted, and the first relation of
 * a kind on a message creates the SDK's Relations collection without any event the timeline
 * hears, so without this the first reaction in an E2EE room showed only on the next re-render.
 */
export const useDecryptedRelation = (room: Room, onAggregated: () => void) => {
  useEffect(() => {
    const { client } = room;
    const handleDecrypted = (event: MatrixEvent) => {
      aggregateDecryptedRelation(room, event)
        .then((aggregated) => {
          if (aggregated) {
            onAggregated();
          }
        })
        .catch(() => undefined);
    };

    client.on(MatrixEventEvent.Decrypted, handleDecrypted);
    return () => {
      client.removeListener(MatrixEventEvent.Decrypted, handleDecrypted);
    };
  }, [room, onAggregated]);
};
