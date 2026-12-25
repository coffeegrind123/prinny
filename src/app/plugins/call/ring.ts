import { EventType, MatrixClient, MatrixEvent, RelationType, Room } from 'matrix-js-sdk';
import { StateEvent } from '../../../types/matrix/room';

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

/**
 * Whether the ring was settled before anyone here looked: a page that starts for a call gets the
 * ring and what followed in one sync, and no change is reported for what it never saw.
 */
export const wasRingSettled = (
  room: Room,
  userId: string,
  caller: string,
  ringEventId: string,
): boolean => {
  const ring = room.findEventById(ringEventId);
  if (!ring) return false;
  if (ring.isRedacted()) return true;

  const memberships = room.currentState.getStateEvents(StateEvent.GroupCallMemberPrefix);
  const isActive = (event: MatrixEvent) => 'application' in event.getContent();
  // A caller without any membership is not proof: newer ones are not room state.
  const callers = memberships.filter((event) => event.getSender() === caller);
  if (callers.length > 0 && !callers.some(isActive)) return true;
  // Only since the ring: one left behind by a crash says nothing about this call.
  if (
    memberships.some((e) => e.getSender() === userId && isActive(e) && e.getTs() > ring.getTs())
  ) {
    return true;
  }
  return room
    .getLiveTimeline()
    .getEvents()
    .some((event) => isOwnDecline(event, userId, ringEventId));
};
