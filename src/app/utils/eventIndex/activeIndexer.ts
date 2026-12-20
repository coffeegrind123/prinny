import { useSyncExternalStore } from 'react';
import type { EventIndexer, IndexerStatus } from './EventIndexer';

/**
 * The one indexer of the running client, set by `EventIndexFeature` and read
 * by the search views and the settings page. Module state rather than a React
 * context: the settings dialog and the search pages are mounted in different
 * subtrees, and there is only ever one client per page.
 */

let active: EventIndexer | null = null;
let unsubscribeActive: (() => void) | null = null;
const listeners = new Set<() => void>();

const CLOSED: IndexerStatus = { state: 'closed', pendingRoomIds: [], revision: 0 };

/** Snapshot read by `useSyncExternalStore`; replaced, never mutated. */
let snapshot: { indexer: EventIndexer | null; status: IndexerStatus } = {
  indexer: null,
  status: CLOSED,
};

const publish = () => {
  snapshot = { indexer: active, status: active?.getStatus() ?? CLOSED };
  listeners.forEach((fn) => fn());
};

export const setActiveIndexer = (indexer: EventIndexer | null) => {
  if (indexer === active) return;
  unsubscribeActive?.();
  unsubscribeActive = null;
  active = indexer;
  if (indexer) unsubscribeActive = indexer.subscribe(publish);
  publish();
};

export const getActiveIndexer = (): EventIndexer | null => active;

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** The active indexer and its status; re-renders on every status change. */
export const useEventIndex = () => useSyncExternalStore(subscribe, () => snapshot);
