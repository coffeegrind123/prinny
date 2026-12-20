import { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk';
import { rateLimitedActions, RateLimitedFailure } from './matrix';
import { SectionTag, tagChangesForMove } from './roomSections';

/**
 * Sets a room's tags locally after our own write succeeded. `Room.addTags` is what /sync
 * calls when the change comes back, and it emits `Room.tags`, so every tag reader (sections,
 * pins) updates now instead of a round trip later.
 */
export const applyLocalTags = (room: Room, tags: Record<string, unknown>) => {
  room.addTags(new MatrixEvent({ type: 'm.tag', content: { tags } }));
};

/**
 * Moves rooms into `target`, or out of every section when it is undefined. Each room's tag
 * writes are one action; the failures name the rooms that did not move.
 */
export const moveRoomsToSection = async (
  mx: MatrixClient,
  roomIds: string[],
  target: SectionTag | undefined,
): Promise<RateLimitedFailure<string>[]> =>
  rateLimitedActions(roomIds, async (roomId) => {
    const room = mx.getRoom(roomId);
    if (!room) return;
    const change = tagChangesForMove(room.tags, target);
    if (change.add) await mx.setRoomTag(roomId, change.add, {});
    // Added before the old ones go, so a failure part-way leaves the room in the section
    // it was moved to rather than in none.
    for (const tag of change.remove) {
      await mx.deleteRoomTag(roomId, tag);
    }

    const next: Record<string, unknown> = { ...room.tags };
    change.remove.forEach((tag) => delete next[tag]);
    if (change.add) next[change.add] = {};
    applyLocalTags(room, next);
  });
