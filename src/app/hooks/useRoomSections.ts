import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  AccountDataEvents,
  ClientEvent,
  MatrixClient,
  MatrixEvent,
  RoomEvent,
} from 'matrix-js-sdk';
import { KnownMembership } from 'matrix-js-sdk/lib/types';
import { useMatrixClient } from './useMatrixClient';
import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';
import { rateLimitedActions, RateLimitedFailure } from '../utils/matrix';
import { applyLocalTags, moveRoomsToSection } from '../utils/roomSectionWrites';
import {
  addSection,
  orderedSectionTags,
  parseSections,
  placeSection,
  removeSection,
  renameSection,
  reorderSection,
  RoomSection,
  RoomSections,
  SECTION_SETTINGS_EVENT,
  SectionOrderEntry,
  sectionOfRoom,
  SectionTag,
} from '../utils/roomSections';

/**
 * One store per client for the two things sections are made of: the `im.vector.web.settings`
 * account data and the rooms' `m.tag`. One listener each, shared by every list that renders
 * sections (the same reasoning as `useRoomFavourites`: a client caps listeners at 50).
 *
 * Writes are plain HTTP with no local echo; the change comes back down /sync a round trip
 * later. So a successful write is applied locally at once: the settings content is held as a
 * pending value until the server's copy arrives, and a room's tags are set with
 * `Room.addTags`, which is what /sync itself calls and which emits `Room.tags`, so pins
 * (`useRoomFavourites`) see a favourite removed by a move too.
 */
type SectionsEntry = {
  settings?: RoomSections;
  pendingContent?: Record<string, unknown>;
  roomToSection?: Map<string, SectionTag>;
  listeners: Set<() => void>;
  teardown?: () => void;
};

const clientState = new WeakMap<MatrixClient, SectionsEntry>();

const getEntry = (mx: MatrixClient): SectionsEntry => {
  let entry = clientState.get(mx);
  if (!entry) {
    entry = { listeners: new Set() };
    clientState.set(mx, entry);
  }
  return entry;
};

const notify = (entry: SectionsEntry) => entry.listeners.forEach((listener) => listener());

const readSettingsContent = (mx: MatrixClient): unknown =>
  mx.getAccountData(SECTION_SETTINGS_EVENT as keyof AccountDataEvents)?.getContent();

const ensureListener = (mx: MatrixClient, entry: SectionsEntry) => {
  if (entry.teardown) return;

  const onAccountData = (event: MatrixEvent) => {
    if (event.getType() !== SECTION_SETTINGS_EVENT) return;
    entry.pendingContent = undefined;
    entry.settings = undefined;
    entry.roomToSection = undefined;
    notify(entry);
  };
  const onTags = () => {
    entry.roomToSection = undefined;
    notify(entry);
  };

  mx.on(ClientEvent.AccountData, onAccountData);
  mx.on(RoomEvent.Tags, onTags);
  // A joined room's tags can be set before the client re-emits its events.
  mx.on(ClientEvent.Room, onTags);
  // Only joined rooms count, so a leave or a join changes the map too.
  mx.on(RoomEvent.MyMembership, onTags);
  entry.teardown = () => {
    mx.removeListener(RoomEvent.MyMembership, onTags);
    mx.removeListener(ClientEvent.AccountData, onAccountData);
    mx.removeListener(RoomEvent.Tags, onTags);
    mx.removeListener(ClientEvent.Room, onTags);
  };
};

const currentContent = (mx: MatrixClient, entry: SectionsEntry): unknown =>
  entry.pendingContent ?? readSettingsContent(mx);

const getSettings = (mx: MatrixClient): RoomSections => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  if (!entry.settings) entry.settings = parseSections(currentContent(mx, entry));
  return entry.settings;
};

const getRoomToSection = (mx: MatrixClient): Map<string, SectionTag> => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  if (!entry.roomToSection) {
    const order = orderedSectionTags(getSettings(mx));
    const map = new Map<string, SectionTag>();
    if (order.length > 0) {
      mx.getRooms().forEach((room) => {
        if (room.isSpaceRoom() || room.getMyMembership() !== KnownMembership.Join) return;
        const tag = sectionOfRoom(room.tags, order);
        if (tag) map.set(room.roomId, tag);
      });
    }
    entry.roomToSection = map;
  }
  return entry.roomToSection;
};

const subscribe = (mx: MatrixClient, listener: () => void): (() => void) => {
  const entry = getEntry(mx);
  ensureListener(mx, entry);
  entry.listeners.add(listener);
  return () => {
    entry.listeners.delete(listener);
  };
};

const useSectionsStore = <T>(read: (mx: MatrixClient) => T): T => {
  const mx = useMatrixClient();
  return useSyncExternalStore(
    useCallback((listener: () => void) => subscribe(mx, listener), [mx]),
    useCallback(() => read(mx), [mx, read]),
  );
};

/** Whether the room list shows sections: the `roomListSections` setting. */
export const useSectionsEnabled = (): boolean => {
  const [enabled] = useSetting(settingsAtom, 'roomListSections');
  return enabled;
};

/** The sections and their order, whether or not they are shown. */
export const useRoomSectionSettings = (): RoomSections => useSectionsStore(getSettings);

const EMPTY_MAP: Map<string, SectionTag> = new Map();

/**
 * Room id -> the section it is shown in. Empty while sections are off, so every list that
 * subtracts sectioned rooms from itself is unchanged then.
 */
export const useRoomToSection = (): Map<string, SectionTag> => {
  const enabled = useSectionsEnabled();
  const map = useSectionsStore(getRoomToSection);
  return enabled ? map : EMPTY_MAP;
};

export const useRoomSection = (roomId: string): SectionTag | undefined =>
  useRoomToSection().get(roomId);

const writeSettings = async (mx: MatrixClient, content: Record<string, unknown>) => {
  await mx.setAccountData(
    SECTION_SETTINGS_EVENT as keyof AccountDataEvents,
    content as AccountDataEvents[keyof AccountDataEvents],
  );
  const entry = getEntry(mx);
  entry.pendingContent = content;
  entry.settings = undefined;
  entry.roomToSection = undefined;
  notify(entry);
};

export type SectionActions = {
  create: (section: RoomSection, roomIds: string[]) => Promise<RateLimitedFailure<string>[]>;
  rename: (tag: SectionTag, name: string) => Promise<void>;
  /** Removes the section and takes its rooms back to the plain list. */
  remove: (tag: SectionTag) => Promise<RateLimitedFailure<string>[]>;
  reorder: (source: SectionTag, target: SectionOrderEntry) => Promise<void>;
  place: (source: SectionTag, target: SectionTag, side: 'before' | 'after') => Promise<void>;
  setRooms: (
    tag: SectionTag,
    add: string[],
    removeFrom: string[],
  ) => Promise<RateLimitedFailure<string>[]>;
  moveRoom: (roomId: string, target: SectionTag | undefined) => Promise<void>;
};

export const useSectionActions = (): SectionActions => {
  const mx = useMatrixClient();

  return useMemo<SectionActions>(() => {
    const content = () => currentContent(mx, getEntry(mx));
    return {
      create: async (section, roomIds) => {
        await writeSettings(mx, addSection(content(), section));
        return moveRoomsToSection(mx, roomIds, section.tag);
      },
      rename: async (tag, name) => {
        await writeSettings(mx, renameSection(content(), tag, name));
      },
      remove: async (tag) => {
        // Element leaves the tags on the rooms; they then name a section that no longer
        // exists and are ignored. We clear them, so the rooms' tags stay readable.
        const roomIds = mx
          .getRooms()
          .filter((room) => !!room.tags[tag])
          .map((room) => room.roomId);
        await writeSettings(mx, removeSection(content(), tag));
        return rateLimitedActions(roomIds, async (roomId) => {
          const room = mx.getRoom(roomId);
          if (!room) return;
          await mx.deleteRoomTag(roomId, tag);
          const next: Record<string, unknown> = { ...room.tags };
          delete next[tag];
          applyLocalTags(room, next);
        });
      },
      reorder: async (source, target) => {
        const next = reorderSection(content(), source, target);
        if (next) await writeSettings(mx, next);
      },
      place: async (source, target, side) => {
        const next = placeSection(content(), source, target, side);
        if (next) await writeSettings(mx, next);
      },
      setRooms: async (tag, add, removeFrom) => {
        const added = await moveRoomsToSection(mx, add, tag);
        const removed = await moveRoomsToSection(mx, removeFrom, undefined);
        return [...added, ...removed];
      },
      moveRoom: async (roomId, target) => {
        const failures = await moveRoomsToSection(mx, [roomId], target);
        if (failures.length > 0) throw failures[0].error;
      },
    };
  }, [mx]);
};
