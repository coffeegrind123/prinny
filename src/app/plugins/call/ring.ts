import { EventType, MatrixClient, MatrixEvent, RelationType, Room } from 'matrix-js-sdk';

export type Ring = {
  room: Room;
  /** The ring (RTC notification) event itself, not the call membership it refers to. */
  ringEventId: string;
};

/** Tells the caller, and our other devices, that we do not take the call. */
export const declineRing = async (mx: MatrixClient, ring: Ring): Promise<void> => {
  await mx.sendRtcDecline(ring.room.roomId, ring.ringEventId);
};

/** Whether this event is us declining the ring, on this device or another. */
export const isOwnDecline = (event: MatrixEvent, userId: string, ringEventId: string): boolean => {
  if (event.getSender() !== userId) return false;
  const type = event.getType();
  // Nothing else of ours refers to a ring, so an encrypted one needs no key.
  if (type !== EventType.RTCDecline && type !== EventType.RoomMessageEncrypted) return false;
  const relation = event.getRelation();
  return relation?.rel_type === RelationType.Reference && relation.event_id === ringEventId;
};

/** Whether the call goes on without needing an answer here: it is over, or we are in it already. */
export const isRingOver = (members: { userId?: string }[], userId: string): boolean =>
  members.length === 0 || members.some((member) => member.userId === userId);
