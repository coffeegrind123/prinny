import { describe, expect, it } from 'vitest';
import { MatrixError } from 'matrix-js-sdk';
import { QUERY_STALE_TIME_MS, createQueryClient, shouldRetryQuery } from './queryClient';

const http = (status: number) => new MatrixError({ errcode: 'M_UNKNOWN' }, status);

describe('shouldRetryQuery', () => {
  it.each([400, 401, 403, 404])('does not retry a final %i', (status) => {
    expect(shouldRetryQuery(0, http(status))).toBe(false);
  });

  it.each([408, 429, 500, 502, 503])('retries a transient %i, twice at most', (status) => {
    expect(shouldRetryQuery(0, http(status))).toBe(true);
    expect(shouldRetryQuery(1, http(status))).toBe(true);
    expect(shouldRetryQuery(2, http(status))).toBe(false);
  });

  it('retries a network error', () => {
    expect(shouldRetryQuery(0, new TypeError('Failed to fetch'))).toBe(true);
  });
});

it('keeps answers fresh for a minute by default', () => {
  expect(createQueryClient().getDefaultOptions().queries?.staleTime).toBe(QUERY_STALE_TIME_MS);
});
