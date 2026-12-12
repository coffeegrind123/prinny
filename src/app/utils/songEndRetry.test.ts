import { describe, expect, it } from 'vitest';
import { SONG_END_RETRIES, songEndRetryDelay } from './songEndRetry';

const END = 1_800_000_000_000;

describe('songEndRetryDelay', () => {
  it('waits for the first retry after the end', () => {
    expect(songEndRetryDelay(END, END - 10_000)).toBe(10_000 + SONG_END_RETRIES[0]);
  });

  it('moves on to the next retry once one has passed', () => {
    expect(songEndRetryDelay(END, END + SONG_END_RETRIES[0] + 1)).toBe(
      SONG_END_RETRIES[1] - SONG_END_RETRIES[0] - 1,
    );
  });

  it('stops after the last retry', () => {
    expect(
      songEndRetryDelay(END, END + SONG_END_RETRIES[SONG_END_RETRIES.length - 1]),
    ).toBeUndefined();
  });
});
