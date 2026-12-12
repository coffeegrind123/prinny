import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatrixClient, createClient } from 'matrix-js-sdk';
import { getHomeserverUrlPreview, sdkPreviewCacheKey } from './homeserverUrlPreview';
import { BACKOFF_BASE_MS, resetBackoff } from './requestBackoff';

const URL_A = 'https://a.org/page#frag';
const TS = 1_700_000_012_345;

const clientWith = (getPreview: () => Promise<unknown>) => {
  const mx = {
    getUrlPreview: vi.fn(getPreview),
    urlPreviewCache: {} as Record<string, Promise<unknown>>,
  };
  return mx as typeof mx & MatrixClient;
};

describe('getHomeserverUrlPreview', () => {
  beforeEach(resetBackoff);
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keys like the SDK does (pinned against the real client)', async () => {
    const mx = createClient({ baseUrl: 'https://hs.example.org' });
    vi.spyOn(mx, 'isVersionSupported').mockResolvedValue(true);
    vi.spyOn(mx.http, 'authedRequest').mockRejectedValue(new Error('502'));

    await expect(mx.getUrlPreview(URL_A, TS)).rejects.toThrow('502');

    expect(Object.keys(mx.urlPreviewCache)).toEqual([sdkPreviewCacheKey(URL_A, TS)]);
  });

  it('drops a failed preview from the SDK cache', async () => {
    const mx = clientWith(() => Promise.reject(new Error('502')));
    const cached = Promise.reject(new Error('502'));
    cached.catch(() => undefined);
    mx.urlPreviewCache[sdkPreviewCacheKey(URL_A, TS)] = cached;

    await expect(getHomeserverUrlPreview(mx, URL_A, TS)).rejects.toThrow('502');

    expect(Object.keys(mx.urlPreviewCache)).toEqual([]);
  });

  it('does not ask again right after a failure', async () => {
    const mx = clientWith(() => Promise.reject(new Error('502')));

    await expect(getHomeserverUrlPreview(mx, URL_A, TS)).rejects.toThrow('502');
    await expect(getHomeserverUrlPreview(mx, URL_A, TS)).rejects.toThrow('failed a moment ago');

    expect(mx.getUrlPreview).toHaveBeenCalledTimes(1);
  });

  it('asks again once the wait is over', async () => {
    vi.useFakeTimers();
    const mx = clientWith(() => Promise.resolve({ 'og:title': 'ok' }));
    mx.getUrlPreview.mockRejectedValueOnce(new Error('502'));

    await expect(getHomeserverUrlPreview(mx, URL_A, TS)).rejects.toThrow('502');
    vi.advanceTimersByTime(BACKOFF_BASE_MS);

    await expect(getHomeserverUrlPreview(mx, URL_A, TS)).resolves.toEqual({ 'og:title': 'ok' });
  });

  it('tolerates a URL the SDK cannot parse', async () => {
    const mx = clientWith(() => Promise.reject(new Error('bad url')));
    await expect(getHomeserverUrlPreview(mx, 'not a url', TS)).rejects.toThrow('bad url');
  });
});
