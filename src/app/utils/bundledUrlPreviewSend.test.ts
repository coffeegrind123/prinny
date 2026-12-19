import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPreviewUrlResponse, MatrixClient } from 'matrix-js-sdk';
import {
  BUNDLE_PREVIEW_WAIT_MS,
  BundleSource,
  buildUrlPreviewBundle,
  bundleForEdit,
  prepareBundleImage,
  withDeadline,
} from './bundledUrlPreviewSend';

const pv = (value: Record<string, unknown>): IPreviewUrlResponse =>
  value as unknown as IPreviewUrlResponse;

const ENC = {
  v: 'v2',
  url: 'mxc://example.org/cipher',
  key: { alg: 'A256CTR', ext: true, k: 'abc', key_ops: ['encrypt', 'decrypt'], kty: 'oct' },
  iv: 'iv',
  hashes: { sha256: 'hash' },
};

const ready = (
  preview: Record<string, unknown> | undefined,
  image?: { encrypted: typeof ENC } | { mxc: string },
): BundleSource => ({
  preview: Promise.resolve(preview && pv(preview)),
  image: Promise.resolve(image ? async () => image : undefined),
});

afterEach(() => {
  vi.useRealTimers();
});

describe('buildUrlPreviewBundle', () => {
  it('leaves the key out for a message without links', async () => {
    expect(await buildUrlPreviewBundle([], new Set(), () => undefined)).toBeUndefined();
  });

  it('sends [] when every link was removed', async () => {
    expect(
      await buildUrlPreviewBundle(['https://a.example/'], new Set(['https://a.example/']), () =>
        ready({ 'og:title': 'A' }),
      ),
    ).toEqual([]);
  });

  it('builds entries in message order, skipping removed links', async () => {
    const sources: Record<string, BundleSource> = {
      'https://a.example/': ready({ 'og:title': 'A' }, { encrypted: ENC }),
      'https://c.example/': ready(
        { 'og:title': 'C', 'og:image': 'mxc://s/c' },
        { mxc: 'mxc://s/c' },
      ),
    };
    const bundle = await buildUrlPreviewBundle(
      ['https://a.example/', 'https://b.example/', 'https://c.example/'],
      new Set(['https://b.example/']),
      (url) => sources[url],
    );
    expect(bundle).toEqual([
      { matched_url: 'https://a.example/', 'og:title': 'A', 'beeper:image:encryption': ENC },
      { matched_url: 'https://c.example/', 'og:title': 'C', 'og:image': 'mxc://s/c' },
    ]);
  });

  it('sends matched_url only for a failed or unknown preview', async () => {
    const bundle = await buildUrlPreviewBundle(
      ['https://a.example/', 'https://b.example/'],
      new Set(),
      (url) =>
        url === 'https://a.example/'
          ? { preview: Promise.reject(new Error('502')), image: Promise.resolve(undefined) }
          : undefined,
    );
    expect(bundle).toEqual([
      { matched_url: 'https://a.example/' },
      { matched_url: 'https://b.example/' },
    ]);
  });

  it('does not wait forever for a slow preview', async () => {
    vi.useFakeTimers();
    const pending = buildUrlPreviewBundle(['https://a.example/'], new Set(), () => ({
      preview: new Promise(() => undefined),
      image: new Promise(() => undefined),
    }));
    await vi.advanceTimersByTimeAsync(BUNDLE_PREVIEW_WAIT_MS + 1);
    expect(await pending).toEqual([{ matched_url: 'https://a.example/' }]);
  });

  it('keeps the text when the image upload fails', async () => {
    const bundle = await buildUrlPreviewBundle(['https://a.example/'], new Set(), () => ({
      preview: Promise.resolve(pv({ 'og:title': 'A' })),
      image: Promise.resolve(() => Promise.reject(new Error('413'))),
    }));
    expect(bundle).toEqual([{ matched_url: 'https://a.example/', 'og:title': 'A' }]);
  });
});

describe('withDeadline', () => {
  it('resolves undefined on rejection', async () => {
    expect(await withDeadline(Promise.reject(new Error('x')), 1000)).toBeUndefined();
  });
});

describe('prepareBundleImage', () => {
  const mx = {} as MatrixClient;

  it('has nothing to do without an mxc image', async () => {
    expect(await prepareBundleImage(mx, pv({ 'og:image': 'https://x/y.png' }), true, true)).toBe(
      undefined,
    );
  });

  it('passes the homeserver mxc through in an unencrypted room', async () => {
    const finish = await prepareBundleImage(mx, pv({ 'og:image': 'mxc://s/i' }), false, true);
    expect(await finish?.()).toEqual({ mxc: 'mxc://s/i' });
  });
});

describe('bundleForEdit', () => {
  const A = 'https://a.example/';
  const B = 'https://b.example/';
  const C = 'https://c.example/';
  const entryA = { matched_url: A, 'og:title': 'A', 'beeper:image:encryption': ENC };

  it('has no bundle without links', async () => {
    expect(await bundleForEdit([], [A], [entryA], undefined)).toBeUndefined();
  });

  it('adds none to an original without one unless sending previews', async () => {
    expect(await bundleForEdit([A], [A], undefined, undefined)).toBeUndefined();
    expect(
      await bundleForEdit([A], [A], undefined, async (urls) =>
        urls.map((url) => ({ matched_url: url, 'og:title': 'new' })),
      ),
    ).toEqual([{ matched_url: A, 'og:title': 'new' }]);
  });

  it('keeps old entries, re-removes removed links and previews new ones', async () => {
    const fetchNew = vi.fn(async (urls: string[]) =>
      urls.map((url) => ({ matched_url: url, 'og:title': 'fresh' })),
    );
    // The original had A (bundled) and B (removed by the sender); the edit adds C.
    expect(await bundleForEdit([A, B, C], [A, B], [entryA], fetchNew)).toEqual([
      entryA,
      { matched_url: C, 'og:title': 'fresh' },
    ]);
    expect(fetchNew).toHaveBeenCalledWith([C]);
  });

  it('sends new links as matched_url only when not sending previews', async () => {
    expect(await bundleForEdit([A, C], [A], [entryA], undefined)).toEqual([
      entryA,
      { matched_url: C },
    ]);
  });

  it('keeps an opt-out', async () => {
    expect(await bundleForEdit([A], [A], [], undefined)).toEqual([]);
  });
});
