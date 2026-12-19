import { Direction, IContextResponse, IEvent, MatrixClient, Method } from 'matrix-js-sdk';
import { rateLimitedActions, RateLimitedFailure } from './matrix';

/**
 * Event types a bulk removal never touches, as in Element's BulkRedactDialog.
 * Redacting the create, server ACL or encryption event breaks the room
 * (matrix-org/synapse#4042), and redacting a redaction does nothing.
 */
export const PROTECTED_EVENT_TYPES: readonly string[] = [
  'm.room.create',
  'm.room.server_acl',
  'm.room.encryption',
  'm.room.redaction',
];

/** Page size of each /messages request in a scan. */
const SCAN_PAGE_SIZE = 100;

/**
 * Above this many senders the /messages filter is left out (it goes in the
 * query string) and senders are matched on the client only.
 */
const FILTER_MAX_SENDERS = 50;

export type RedactFilter = {
  senders: string[];
  /** Only these event types; empty or missing means every type. */
  types?: string[];
  /** Leave state events (membership, profile, room settings) alone. */
  keepState?: boolean;
};

/** The parts of an event the filter reads, so a raw /messages event fits. */
type FilterableEvent = Pick<IEvent, 'type' | 'sender'> & {
  state_key?: string;
  unsigned?: { redacted_because?: unknown };
};

export const isRedactable = (event: FilterableEvent, filter: RedactFilter): boolean => {
  if (!filter.senders.includes(event.sender)) {
    return false;
  }

  if (event.unsigned?.redacted_because !== undefined) {
    return false;
  }

  if (PROTECTED_EVENT_TYPES.includes(event.type)) {
    return false;
  }

  if (filter.types && filter.types.length > 0 && !filter.types.includes(event.type)) {
    return false;
  }

  if (filter.keepState && event.state_key !== undefined) {
    return false;
  }

  return true;
};

const isNotFound = (err: unknown): boolean =>
  typeof err === 'object' &&
  err !== null &&
  ((err as { errcode?: string }).errcode === 'M_NOT_FOUND' ||
    (err as { httpStatus?: number }).httpStatus === 404);

export type ScanProgress = { scanned: number; matched: number };

export type ScanOptions = {
  /** Oldest origin_server_ts to include, in ms. 0 scans the whole room. */
  since: number;
  signal?: AbortSignal;
  onProgress?: (progress: ScanProgress) => void;
};

/**
 * Collects the events from `since` up to now that `filter` would redact,
 * oldest first. Without `keepState`, the caller can apply it afterwards.
 *
 * It finds the first event at or after `since` with /timestamp_to_event,
 * takes a pagination token from /context, then walks /messages forwards to
 * the live end. When no event is that recent the room has nothing to scan.
 */
export const scanRedactableEvents = async (
  mx: MatrixClient,
  roomId: string,
  filter: RedactFilter,
  { since, signal, onProgress }: ScanOptions,
): Promise<IEvent[]> => {
  const room = encodeURIComponent(roomId);

  let startEventId: string;
  try {
    startEventId = (await mx.timestampToEvent(roomId, since, Direction.Forward)).event_id;
  } catch (err) {
    if (isNotFound(err)) {
      return [];
    }
    throw err;
  }
  signal?.throwIfAborted();

  const context = await mx.http.authedRequest<IContextResponse>(
    Method.Get,
    `/rooms/${room}/context/${encodeURIComponent(startEventId)}`,
    { limit: '0' },
  );

  const serverFilter: Record<string, unknown> = {
    lazy_load_members: true,
    not_types: PROTECTED_EVENT_TYPES,
  };
  if (filter.senders.length <= FILTER_MAX_SENDERS) {
    serverFilter.senders = filter.senders;
  }
  if (filter.types && filter.types.length > 0) {
    serverFilter.types = filter.types;
  }

  const matched: IEvent[] = [];
  const seen = new Set<string>();
  let scanned = 0;
  let token: string | undefined = context.start;

  while (token) {
    signal?.throwIfAborted();
    // Pages depend on the previous page's token, so they run one at a time.
    const page: { chunk: IEvent[]; end?: string } = await mx.http.authedRequest(
      Method.Get,
      `/rooms/${room}/messages`,
      {
        from: token,
        dir: Direction.Forward,
        limit: String(SCAN_PAGE_SIZE),
        filter: JSON.stringify(serverFilter),
      },
    );

    page.chunk.forEach((event) => {
      if (seen.has(event.event_id)) {
        return;
      }
      seen.add(event.event_id);
      scanned += 1;

      if (event.origin_server_ts >= since && isRedactable(event, filter)) {
        matched.push(event);
      }
    });
    onProgress?.({ scanned, matched: matched.length });

    if (page.chunk.length === 0 || page.end === token) {
      break;
    }
    token = page.end;
  }

  return matched;
};

export type RedactProgress = { done: number; total: number; failed: number };

/** Redacts each event in order, waiting out rate limits. Returns the ones that failed. */
export const redactEvents = async (
  mx: MatrixClient,
  roomId: string,
  eventIds: string[],
  reason?: string,
  onProgress?: (progress: RedactProgress) => void,
): Promise<RateLimitedFailure<string>[]> => {
  let done = 0;
  let failed = 0;

  const failures = await rateLimitedActions(eventIds, async (eventId) => {
    try {
      await mx.redactEvent(roomId, eventId, undefined, reason ? { reason } : undefined);
    } catch (err) {
      // A 429 is retried by rateLimitedActions and does not count as done.
      if ((err as { httpStatus?: number }).httpStatus !== 429) {
        done += 1;
        failed += 1;
        onProgress?.({ done, total: eventIds.length, failed });
      }
      throw err;
    }

    done += 1;
    onProgress?.({ done, total: eventIds.length, failed });
  });

  return failures;
};
