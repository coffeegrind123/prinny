import { QueryClient } from '@tanstack/react-query';

const MAX_RETRIES = 2;

/** Retries network errors, 5xx, 408 and 429, at most twice; any other 4xx is final. */
export const shouldRetryQuery = (failureCount: number, error: unknown): boolean => {
  const status = (error as { httpStatus?: unknown } | null)?.httpStatus;
  if (
    typeof status === 'number' &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
  ) {
    return false;
  }
  return failureCount < MAX_RETRIES;
};

// Server answers (room summaries, protocol lists) stay fresh for a minute, so remounting the same
// card does not ask again; queries that need fresher data set their own `staleTime`.
export const QUERY_STALE_TIME_MS = 60_000;

/**
 * The app's query client. The library default retried every failure three times, a 403 or 404
 * included, and treated every answer as stale at once, so each remount asked the server again.
 */
export const createQueryClient = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetryQuery, staleTime: QUERY_STALE_TIME_MS },
    },
  });
