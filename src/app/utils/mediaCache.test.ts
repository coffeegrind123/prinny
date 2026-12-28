import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachmentCacheKey, createMediaCache } from './mediaCache';

const blobOf = (bytes: number) => new Blob([new Uint8Array(bytes)]);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('mediaCache', () => {
  let live: Set<string>;
  beforeEach(() => {
    live = new Set();
    let next = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      next += 1;
      live.add(`blob:${next}`);
      return `blob:${next}`;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      live.delete(url);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('loads a file once for everything that shows it', async () => {
    const cache = createMediaCache(100);
    const load = vi.fn(async () => blobOf(10));
    const chat = cache.acquire('a', load);
    const viewer = cache.acquire('a', load);
    expect(await viewer.url).toBe(await chat.url);
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.peek('a')).toBe(await chat.url);
  });

  it('keeps the file for the other holder when one lets go', async () => {
    const cache = createMediaCache(0);
    const chat = cache.acquire('a', async () => blobOf(10));
    const viewer = cache.acquire('a', async () => blobOf(10));
    const url = await chat.url;
    viewer.release();
    viewer.release();
    await flush();
    expect(live.has(url)).toBe(true);
    chat.release();
    await flush();
    expect(live.size).toBe(0);
  });

  it('reuses a file nothing is showing, until the limit pushes out the oldest', async () => {
    const cache = createMediaCache(25);
    const load = vi.fn(async () => blobOf(10));
    for (const key of ['a', 'b']) {
      const lease = cache.acquire(key, load);
      await lease.url;
      lease.release();
      await flush();
    }
    // using `a` again makes `b` the oldest
    const again = cache.acquire('a', load);
    await again.url;
    again.release();
    await flush();
    expect(load).toHaveBeenCalledTimes(2);

    const c = cache.acquire('c', load);
    await c.url;
    c.release();
    await flush();
    expect(cache.peek('a')).toBeDefined();
    expect(cache.peek('b')).toBeUndefined();
    expect(cache.peek('c')).toBeDefined();
    expect(live.size).toBe(2);
  });

  it('cancels a download once nobody waits for it, and starts over when asked again', async () => {
    const cache = createMediaCache(100);
    const signals: AbortSignal[] = [];
    const load = (signal: AbortSignal) => {
      signals.push(signal);
      return new Promise<Blob>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      });
    };
    const first = cache.acquire('a', load);
    const second = cache.acquire('a', load);
    first.release();
    await flush();
    expect(signals[0].aborted).toBe(false);
    second.release();
    await flush();
    expect(signals[0].aborted).toBe(true);
    cache.acquire('a', load);
    expect(signals).toHaveLength(2);
    expect(signals[1].aborted).toBe(false);
  });

  it('hands a running download over within the same tick', async () => {
    const cache = createMediaCache(100);
    const load = vi.fn(async () => blobOf(10));
    cache.acquire('a', load).release();
    const next = cache.acquire('a', load);
    await expect(next.url).resolves.toMatch(/^blob:/);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('makes no object URL when a cancelled loader finishes anyway', async () => {
    const cache = createMediaCache(100);
    let finish: (blob: Blob) => void = () => undefined;
    const lease = cache.acquire('a', () => new Promise((resolve) => (finish = resolve)));
    lease.release();
    await flush();
    finish(blobOf(10));
    await expect(lease.url).rejects.toThrow();
    expect(live.size).toBe(0);
  });

  it('does not remember a failure', async () => {
    const cache = createMediaCache(100);
    const failed = cache.acquire('a', async () => {
      throw new Error('offline');
    });
    await expect(failed.url).rejects.toThrow('offline');
    const retry = cache.acquire('a', async () => blobOf(10));
    failed.release();
    await expect(retry.url).resolves.toMatch(/^blob:/);
    await flush();
    expect(live.size).toBe(1);
  });
});

describe('attachmentCacheKey', () => {
  const encInfo = {
    v: 'v2',
    key: { alg: 'A256CTR', ext: true, k: 'k1', key_ops: ['decrypt'], kty: 'oct' },
    iv: 'iv1',
    hashes: { sha256: 'h1' },
  } as Parameters<typeof attachmentCacheKey>[2] & object;

  it('separates the same address decrypted in another way', () => {
    const keys = [
      attachmentCacheKey('u', 'image/png'),
      attachmentCacheKey('u', 'image/jpeg'),
      attachmentCacheKey('u', 'image/png', encInfo),
      attachmentCacheKey('u', 'image/png', { ...encInfo, iv: 'iv2' }),
      attachmentCacheKey('u', 'image/png', { ...encInfo, hashes: { sha256: 'h2' } }),
      attachmentCacheKey('u', 'image/png', { ...encInfo, key: { ...encInfo.key, k: 'k2' } }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(attachmentCacheKey('u', 'image/png', { ...encInfo })).toBe(keys[2]);
  });

  it('accepts malformed file info', () => {
    expect(() => attachmentCacheKey('u', 'image/png', {} as typeof encInfo)).not.toThrow();
  });
});
