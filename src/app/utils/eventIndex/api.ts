import { invoke } from '@tauri-apps/api/core';
import type { IEventWithRoomId, IResultContext } from 'matrix-js-sdk';
import { isTauriDesktop } from '../platform';

/**
 * The desktop shell's encrypted search index (`src-tauri/src/event_index/`).
 * Every function here is a command of that module; the shape of each argument
 * and result is the Rust side's, field for field.
 */

/** How message text is split into searchable terms. */
export type IndexTokenizer = 'words' | 'stemmed' | 'ngram';

export const INDEX_TOKENIZERS: IndexTokenizer[] = ['words', 'stemmed', 'ngram'];

export type IndexErrorCode =
  'keyringUnavailable' | 'wrongKey' | 'database' | 'io' | 'notOpen' | 'invalid';

export type IndexError = { code: IndexErrorCode; message: string };

export const isIndexError = (e: unknown): e is IndexError =>
  typeof e === 'object' &&
  e !== null &&
  typeof (e as IndexError).code === 'string' &&
  typeof (e as IndexError).message === 'string';

export type IndexEventKind = 'message' | 'name' | 'topic';

export type IndexEvent = {
  eventId: string;
  roomId: string;
  sender: string;
  ts: number;
  kind: IndexEventKind;
  msgtype?: string;
  /** The searchable text. For an edit, its new body. */
  body: string;
  hasUrl: boolean;
  /** For an edit, the event it replaces. */
  replaces?: string;
  /** The decrypted event, returned as is in results. */
  source: IEventWithRoomId;
  displayname?: string;
  avatarUrl?: string;
};

/** A place to continue crawling a room from. `direction` is matrix-js-sdk's `Direction`. */
export type Checkpoint = {
  roomId: string;
  token: string;
  direction: 'b' | 'f';
  /** Keep going past history that is already indexed (the room's first crawl). */
  fullCrawl: boolean;
};

export type IndexSearchArgs = {
  term: string;
  /** Undefined searches every indexed room; an empty list searches none. */
  roomIds?: string[];
  senders?: string[];
  /** Inclusive, ms since epoch. */
  after?: number;
  /** Exclusive, ms since epoch. */
  before?: number;
  msgtypes?: string[];
  hasUrl?: boolean;
  order: 'recent' | 'rank';
  limit: number;
  offset: number;
  contextBefore?: number;
  contextAfter?: number;
};

export type IndexHit = {
  rank: number;
  result: IEventWithRoomId;
  context: IResultContext;
};

export type IndexSearchPage = {
  count: number;
  results: IndexHit[];
  highlights: string[];
  nextOffset?: number | null;
};

export type IndexOpenInfo = {
  created: boolean;
  retokenized: boolean;
  eventCount: number;
};

export type IndexAddResult = { added: number; alreadyIndexed: boolean };

export type IndexStats = {
  eventCount: number;
  roomCount: number;
  size: number;
  checkpointCount: number;
};

/** Whether this build has the index at all: the desktop shell, not the web or Android. */
export const eventIndexSupported = (): Promise<boolean> => isTauriDesktop();

export const openIndex = (userId: string, deviceId: string, tokenizer: IndexTokenizer) =>
  invoke<IndexOpenInfo>('event_index_open', { userId, deviceId, tokenizer });

export const closeIndex = () => invoke<void>('event_index_close');

export const deleteIndex = (userId: string, deviceId: string) =>
  invoke<void>('event_index_delete', { userId, deviceId });

export const deleteAllIndexes = () => invoke<void>('event_index_delete_all');

export const addEvents = (
  events: IndexEvent[],
  checkpoint?: Checkpoint | null,
  oldCheckpoint?: Checkpoint | null,
) =>
  invoke<IndexAddResult>('event_index_add', {
    events,
    checkpoint: checkpoint ?? null,
    oldCheckpoint: oldCheckpoint ?? null,
  });

export const deleteEvents = (eventIds: string[]) =>
  invoke<number>('event_index_delete_events', { eventIds });

export const deleteRoom = (roomId: string) => invoke<number>('event_index_delete_room', { roomId });

export const searchIndex = (args: IndexSearchArgs) =>
  invoke<IndexSearchPage>('event_index_search', { args });

export const loadCheckpoints = () => invoke<Checkpoint[]>('event_index_checkpoints');

export const addCheckpoint = (checkpoint: Checkpoint) =>
  invoke<void>('event_index_add_checkpoint', { checkpoint });

export const removeCheckpoint = (checkpoint: Checkpoint) =>
  invoke<void>('event_index_remove_checkpoint', { checkpoint });

export const indexedRooms = () => invoke<string[]>('event_index_indexed_rooms');

export const indexStats = () => invoke<IndexStats>('event_index_stats');

/** The calls the indexer makes, as one object so tests can stand in for the shell. */
export type IndexBackend = {
  open: typeof openIndex;
  close: typeof closeIndex;
  remove: typeof deleteIndex;
  addEvents: typeof addEvents;
  deleteEvents: typeof deleteEvents;
  deleteRoom: typeof deleteRoom;
  search: typeof searchIndex;
  loadCheckpoints: typeof loadCheckpoints;
  addCheckpoint: typeof addCheckpoint;
  removeCheckpoint: typeof removeCheckpoint;
  indexedRooms: typeof indexedRooms;
  stats: typeof indexStats;
};

export const tauriIndexBackend: IndexBackend = {
  open: openIndex,
  close: closeIndex,
  remove: deleteIndex,
  addEvents,
  deleteEvents,
  deleteRoom,
  search: searchIndex,
  loadCheckpoints,
  addCheckpoint,
  removeCheckpoint,
  indexedRooms,
  stats: indexStats,
};
