import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatrixClient } from 'matrix-js-sdk';
import { MSC4429_STABLE, retrySyncStartupVersionsCheck } from './syncStartupVersions';

const client = (check: (feature: string) => Promise<boolean>) =>
  ({
    clientRunning: true,
    doesServerSupportUnstableFeature: vi.fn(check),
  }) as unknown as MatrixClient & { clientRunning: boolean };

describe('retrySyncStartupVersionsCheck', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits out a failed /versions instead of stopping the sync startup for good', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const mx = client(async () => {
      calls += 1;
      if (calls < 3) throw new Error('502 Bad Gateway');
      return true;
    });
    retrySyncStartupVersionsCheck(mx);

    const answer = mx.doesServerSupportUnstableFeature(MSC4429_STABLE);
    await vi.runAllTimersAsync();

    await expect(answer).resolves.toBe(true);
    expect(calls).toBe(3);
  });

  it('gives up once the client is stopped', async () => {
    vi.useFakeTimers();
    const mx = client(async () => {
      throw new Error('offline');
    });
    retrySyncStartupVersionsCheck(mx);

    const answer = mx.doesServerSupportUnstableFeature(MSC4429_STABLE);
    const settled = expect(answer).rejects.toThrow('offline');
    mx.clientRunning = false;
    await vi.runAllTimersAsync();
    await settled;
  });

  it('leaves every other feature check as it was', async () => {
    const mx = client(async () => {
      throw new Error('offline');
    });
    retrySyncStartupVersionsCheck(mx);
    await expect(mx.doesServerSupportUnstableFeature('org.example.other')).rejects.toThrow(
      'offline',
    );
  });
});
