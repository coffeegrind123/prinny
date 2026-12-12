import type { MatrixClient } from 'matrix-js-sdk';

/** The /versions flag js-sdk's sync startup asks for when MSC4429 profile fields are on. */
export const MSC4429_STABLE = 'org.matrix.msc4429.stable';

// Seconds between attempts; the last one repeats.
const RETRY_DELAYS_MS = [1000, 2000, 5000, 10_000, 30_000];

/**
 * js-sdk 45's sync startup awaits `doesServerSupportUnstableFeature(MSC4429_STABLE)` (in
 * `prepareSyncFilterUserProfiles`) with no catch, unlike its push rules and filter steps, which
 * wait for the server and try again. One failed /versions request there aborted the sync for
 * good: no new messages until a reload. This makes that one check wait out failures the same way,
 * for as long as the client runs. Every other feature check behaves as before.
 *
 * Done here rather than by gating startClient on /versions, which would also hold back the cached
 * room list the SDK shows while those checks run.
 */
const wrapped = new WeakSet<MatrixClient>();

export const retrySyncStartupVersionsCheck = (mx: MatrixClient): void => {
  if (wrapped.has(mx)) {
    return;
  }
  wrapped.add(mx);
  const check = mx.doesServerSupportUnstableFeature.bind(mx);

  // eslint-disable-next-line no-param-reassign
  mx.doesServerSupportUnstableFeature = async (feature: string): Promise<boolean> => {
    if (feature !== MSC4429_STABLE) {
      return check(feature);
    }
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await check(feature);
      } catch (err) {
        if (!mx.clientRunning) {
          throw err;
        }
        const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
        console.warn(`[sync] /versions failed during sync startup; retrying in ${delay} ms`, err);
        await new Promise((resolve) => {
          setTimeout(resolve, delay);
        });
        if (!mx.clientRunning) {
          throw err;
        }
      }
    }
  };
};
