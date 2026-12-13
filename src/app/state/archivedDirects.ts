import { atom, useSetAtom } from 'jotai';
import { ClientEvent, MatrixClient, Room, RoomEvent, RoomEventHandlerMap } from 'matrix-js-sdk';
import { useEffect } from 'react';
import { mDirectAtom } from './mDirectList';

/** Room tag on a DM the user archived; room tags sync to the account's other sessions. */
export const ARCHIVED_ROOM_TAG = 'app.prinny.archived';

/**
 * The meow fork's tag for the same thing. Read so a DM archived there shows as
 * archived here too, and removed on unarchive so it does not come back.
 */
export const FOREIGN_ARCHIVED_ROOM_TAGS = ['club.stablecat.pinniped.archived'];

const ALL_ARCHIVED_TAGS = [ARCHIVED_ROOM_TAG, ...FOREIGN_ARCHIVED_ROOM_TAGS];

export const hasArchivedTag = (room: Room): boolean =>
  ALL_ARCHIVED_TAGS.some((tag) => Object.prototype.hasOwnProperty.call(room.tags, tag));

/** Rooms carrying an archived tag, DMs or not. */
export const archivedRoomsAtom = atom<Set<string>>(new Set<string>());

/**
 * Archived DMs: the tagged rooms m.direct lists. A room that stops being a DM
 * keeps its tag but is listed, notified and counted like any other room.
 */
export const archivedDirectsAtom = atom((get) => {
  const directs = get(mDirectAtom);
  return new Set(Array.from(get(archivedRoomsAtom)).filter((roomId) => directs.has(roomId)));
});

export const withRoom = (rooms: Set<string>, roomId: string, archived: boolean): Set<string> => {
  if (rooms.has(roomId) === archived) {
    return rooms;
  }
  const next = new Set(rooms);
  if (archived) {
    next.add(roomId);
  } else {
    next.delete(roomId);
  }
  return next;
};

export const useBindArchivedRoomsAtom = (
  mx: MatrixClient,
  archivedRooms: typeof archivedRoomsAtom,
) => {
  const setArchivedRooms = useSetAtom(archivedRooms);

  useEffect(() => {
    setArchivedRooms(
      new Set(
        mx
          .getRooms()
          .filter(hasArchivedTag)
          .map((room) => room.roomId),
      ),
    );

    // A room the sync adds already holds its tags.
    const handleRoom = (room: Room) =>
      setArchivedRooms((rooms) => withRoom(rooms, room.roomId, hasArchivedTag(room)));
    const handleTags: RoomEventHandlerMap[RoomEvent.Tags] = (_event, room) => handleRoom(room);
    const handleDeleteRoom = (roomId: string) =>
      setArchivedRooms((rooms) => withRoom(rooms, roomId, false));

    mx.on(ClientEvent.Room, handleRoom);
    mx.on(RoomEvent.Tags, handleTags);
    mx.on(ClientEvent.DeleteRoom, handleDeleteRoom);
    return () => {
      mx.removeListener(ClientEvent.Room, handleRoom);
      mx.removeListener(RoomEvent.Tags, handleTags);
      mx.removeListener(ClientEvent.DeleteRoom, handleDeleteRoom);
    };
  }, [mx, setArchivedRooms]);
};

export const archiveDirect = async (mx: MatrixClient, roomId: string): Promise<void> => {
  await mx.setRoomTag(roomId, ARCHIVED_ROOM_TAG, {});
};

/** Removes every archived tag the room carries, ours and the meow fork's. */
export const unarchiveDirect = async (mx: MatrixClient, roomId: string): Promise<void> => {
  const tags = mx.getRoom(roomId)?.tags ?? {};
  const present = ALL_ARCHIVED_TAGS.filter((tag) =>
    Object.prototype.hasOwnProperty.call(tags, tag),
  );
  // One at a time: Conduit and its forks delete a tag by rewriting the whole
  // m.tag object, so two deletes in flight each write back the other's tag.
  await (present.length > 0 ? present : [ARCHIVED_ROOM_TAG]).reduce<Promise<unknown>>(
    (previous, tag) => previous.then(() => mx.deleteRoomTag(roomId, tag)),
    Promise.resolve(),
  );
};
