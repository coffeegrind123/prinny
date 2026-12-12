import { afterEach, describe, expect, it, vi } from 'vitest';
import { settleWithin } from './settleWithin';

describe('settleWithin', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('settles when the work does', async () => {
    await expect(settleWithin(Promise.resolve('done'), 5000)).resolves.toBe('done');
  });

  it('gives up waiting on work that never settles (a database another tab holds open)', async () => {
    vi.useFakeTimers();
    const settled = settleWithin(new Promise(() => undefined), 5000);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(settled).resolves.toBe('timeout');
  });

  it('swallows a failure: what follows must happen anyway', async () => {
    await expect(settleWithin(Promise.reject(new Error('blocked')), 5000)).resolves.toBe('failed');
  });
});
