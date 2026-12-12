import { useMemo } from 'react';
import { RoomPinnedEventsEventContent } from 'matrix-js-sdk/lib/types';
import { Room } from 'matrix-js-sdk';
import { StateEvent } from '../../types/matrix/room';
import { useStateEvent } from './useStateEvent';

/** The pinned event ids. Anyone with the power to pin can store any shape here. */
export const pinnedEventIds = (content: { pinned?: unknown } | undefined): string[] => {
  const pinned = content?.pinned;
  return Array.isArray(pinned) ? pinned.filter((id): id is string => typeof id === 'string') : [];
};

export const useRoomPinnedEvents = (room: Room): string[] => {
  const pinEvent = useStateEvent(room, StateEvent.RoomPinnedEvents);
  const events = useMemo(
    () => pinnedEventIds(pinEvent?.getContent<RoomPinnedEventsEventContent>()),
    [pinEvent],
  );

  return events;
};
