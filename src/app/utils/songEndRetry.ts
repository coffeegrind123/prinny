/**
 * When to look at someone's rich presence again after their track ends, in ms after the end. The
 * publisher coalesces writes (5 s) and players report the next track late, so one fetch at the
 * exact end usually still saw the old song; past the last retry the regular refresh takes over.
 */
export const SONG_END_RETRIES = [1500, 5000, 12_000, 30_000, 60_000];

/** How long from `now` until the next look after a track ending at `endMs`; none after the last. */
export const songEndRetryDelay = (endMs: number, now: number): number | undefined => {
  const retryAt = SONG_END_RETRIES.map((offset) => endMs + offset).find((ts) => ts > now);
  return retryAt === undefined ? undefined : retryAt - now;
};
