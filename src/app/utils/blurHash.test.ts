import { describe, expect, it } from 'vitest';
import { BLUR_HASH_MAX_EDGE, blurHashSize } from './blurHash';

describe('blurHashSize', () => {
  it('fits the longest edge, keeping the aspect ratio', () => {
    expect(blurHashSize(4000, 3000)).toEqual([BLUR_HASH_MAX_EDGE, 48]);
    expect(blurHashSize(1080, 1920)).toEqual([36, BLUR_HASH_MAX_EDGE]);
  });

  it('never upscales a small source', () => {
    expect(blurHashSize(20, 10)).toEqual([20, 10]);
  });

  it('keeps at least one pixel on a very thin source', () => {
    expect(blurHashSize(10000, 5)).toEqual([BLUR_HASH_MAX_EDGE, 1]);
  });
});
