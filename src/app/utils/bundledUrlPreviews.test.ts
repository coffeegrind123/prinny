import { IPreviewUrlResponse } from 'matrix-js-sdk';
import { describe, expect, it } from 'vitest';
import {
  BUNDLED_URL_PREVIEWS_KEY,
  BundledPreviewKind,
  bundledPreviewUrls,
  bundleEntryFromPreview,
  parseBundledUrlPreviews,
  previewImageMxc,
  rawBundleEntries,
} from './bundledUrlPreviews';

const pv = (value: Record<string, unknown>): IPreviewUrlResponse =>
  value as unknown as IPreviewUrlResponse;

const ENC = {
  v: 'v2',
  url: 'mxc://example.org/cipher',
  key: { alg: 'A256CTR', ext: true, k: 'abc', key_ops: ['encrypt', 'decrypt'], kty: 'oct' },
  iv: 'iv',
  hashes: { sha256: 'hash' },
};

const withBundle = (bundle: unknown) => ({
  msgtype: 'm.text',
  body: 'see https://example.com/a',
  [BUNDLED_URL_PREVIEWS_KEY]: bundle,
});

describe('parseBundledUrlPreviews', () => {
  it('returns undefined for a message without a bundle', () => {
    expect(parseBundledUrlPreviews({ body: 'x' })).toBeUndefined();
    expect(parseBundledUrlPreviews(withBundle('nope'))).toBeUndefined();
    expect(parseBundledUrlPreviews(null)).toBeUndefined();
  });

  it('reads an empty list as the sender opting out', () => {
    expect(parseBundledUrlPreviews(withBundle([]))).toEqual({ optedOut: true });
  });

  it('reads a full unencrypted entry', () => {
    const bundle = parseBundledUrlPreviews(
      withBundle([
        {
          matched_url: 'https://example.com/a',
          'og:title': ' Title ',
          'og:description': 'Desc',
          'og:url': 'https://evil.example/elsewhere',
          'og:image': 'mxc://example.org/img',
          'og:image:type': 'image/png',
          'og:image:width': 800,
          'og:image:height': '600',
        },
      ]),
    );
    expect(bundle?.optedOut).toBe(false);
    if (!bundle || bundle.optedOut) throw new Error('unreachable');
    const entry = bundle.previews.get('https://example.com/a');
    expect(entry).toEqual({
      kind: BundledPreviewKind.Full,
      encryptedImage: undefined,
      preview: {
        'og:title': 'Title',
        'og:description': 'Desc',
        'og:image': 'mxc://example.org/img',
        'og:image:type': 'image/png',
        'og:image:width': 800,
        'og:image:height': 600,
      },
    });
  });

  it('keeps an encrypted image apart from og:image', () => {
    const bundle = parseBundledUrlPreviews(
      withBundle([
        {
          matched_url: 'https://example.com/a',
          'og:image': 'mxc://example.org/plain',
          'beeper:image:encryption': ENC,
        },
      ]),
    );
    if (!bundle || bundle.optedOut) throw new Error('unreachable');
    const entry = bundle.previews.get('https://example.com/a');
    if (entry?.kind !== BundledPreviewKind.Full) throw new Error('not full');
    expect(entry.encryptedImage).toEqual(ENC);
    expect(entry.preview['og:image']).toBeUndefined();
    // Title falls back to the link so the card has something to click.
    expect(entry.preview['og:title']).toBe('https://example.com/a');
  });

  it('treats an entry with nothing usable as url-only', () => {
    const bundle = parseBundledUrlPreviews(
      withBundle([
        { matched_url: 'https://example.com/a' },
        {
          matched_url: 'https://example.com/b',
          'og:image': 'https://not-mxc/x.png',
          'og:title': '',
        },
        { matched_url: 'https://example.com/c', 'beeper:image:encryption': { url: 'mxc://a/b' } },
      ]),
    );
    if (!bundle || bundle.optedOut) throw new Error('unreachable');
    expect([...bundle.previews.values()]).toEqual([
      { kind: BundledPreviewKind.UrlOnly },
      { kind: BundledPreviewKind.UrlOnly },
      { kind: BundledPreviewKind.UrlOnly },
    ]);
  });

  it('drops bad links and keeps the first entry for a link', () => {
    const bundle = parseBundledUrlPreviews(
      withBundle([
        'junk',
        { matched_url: 'javascript:alert(1)', 'og:title': 'x' },
        { matched_url: 'https://example.com/a', 'og:title': 'first' },
        { matched_url: 'https://example.com/a', 'og:title': 'second' },
      ]),
    );
    if (!bundle || bundle.optedOut) throw new Error('unreachable');
    expect([...bundle.previews.keys()]).toEqual(['https://example.com/a']);
    const entry = bundle.previews.get('https://example.com/a');
    if (entry?.kind !== BundledPreviewKind.Full) throw new Error('not full');
    expect(entry.preview['og:title']).toBe('first');
  });

  it('caps text and rejects bad image metadata', () => {
    const bundle = parseBundledUrlPreviews(
      withBundle([
        {
          matched_url: 'https://example.com/a',
          'og:title': 'x'.repeat(5000),
          'og:image': 'mxc://example.org/img',
          'og:image:type': 'text/html',
          'og:image:width': -5,
          'og:image:height': 1.5,
        },
      ]),
    );
    if (!bundle || bundle.optedOut) throw new Error('unreachable');
    const entry = bundle.previews.get('https://example.com/a');
    if (entry?.kind !== BundledPreviewKind.Full) throw new Error('not full');
    expect((entry.preview['og:title'] as string).length).toBe(500);
    expect(entry.preview['og:image:type']).toBeUndefined();
    expect(entry.preview['og:image:width']).toBeUndefined();
    expect(entry.preview['og:image:height']).toBeUndefined();
  });
});

describe('bundledPreviewUrls', () => {
  const urls = ['https://example.com/a', 'https://example.com/b'];

  it('passes the extracted links through without a bundle', () => {
    expect(bundledPreviewUrls(urls, undefined)).toEqual(urls);
  });

  it('shows nothing when the sender opted out', () => {
    expect(bundledPreviewUrls(urls, { optedOut: true })).toEqual([]);
  });

  it('uses the bundle order and drops links absent from the message', () => {
    const bundle = parseBundledUrlPreviews(
      withBundle([
        { matched_url: 'https://example.com/b' },
        { matched_url: 'https://hidden.example/x', 'og:title': 'spoof' },
        { matched_url: 'https://example.com/a' },
      ]),
    );
    expect(bundledPreviewUrls(urls, bundle)).toEqual([
      'https://example.com/b',
      'https://example.com/a',
    ]);
  });
});

describe('bundleEntryFromPreview', () => {
  it('sends only matched_url without a preview', () => {
    expect(bundleEntryFromPreview('https://example.com/a', undefined)).toEqual({
      matched_url: 'https://example.com/a',
    });
  });

  it('builds an unencrypted entry', () => {
    expect(
      bundleEntryFromPreview(
        'https://example.com/a',
        pv({
          'og:title': 'T',
          'og:description': 'D',
          'og:url': 'https://example.com/canonical',
          'og:image': 'mxc://example.org/img',
          'og:image:type': 'image/jpeg',
          'og:image:width': 1200,
          'og:image:height': 630,
          'matrix:image:size': 4321,
        }),
        { mxc: 'mxc://example.org/img' },
      ),
    ).toEqual({
      matched_url: 'https://example.com/a',
      'og:title': 'T',
      'og:description': 'D',
      'og:url': 'https://example.com/canonical',
      'og:image': 'mxc://example.org/img',
      'og:image:type': 'image/jpeg',
      'og:image:width': 1200,
      'og:image:height': 630,
      'matrix:image:size': 4321,
    });
  });

  it('puts an encrypted image in beeper:image:encryption only', () => {
    const entry = bundleEntryFromPreview(
      'https://example.com/a',
      pv({ 'og:title': 'T', 'og:image': 'mxc://example.org/img' }),
      { encrypted: ENC },
    );
    expect(entry['beeper:image:encryption']).toEqual(ENC);
    expect(entry['og:image']).toBeUndefined();
  });

  it('round-trips through the reader', () => {
    const sent = bundleEntryFromPreview(
      'https://example.com/a',
      pv({ 'og:title': 'T', 'og:image:width': 10, 'og:image:height': 20 }),
      { encrypted: ENC },
    );
    const bundle = parseBundledUrlPreviews(withBundle([sent]));
    if (!bundle || bundle.optedOut) throw new Error('unreachable');
    const read = bundle.previews.get('https://example.com/a');
    if (read?.kind !== BundledPreviewKind.Full) throw new Error('not full');
    expect(read.encryptedImage).toEqual(ENC);
    expect(read.preview['og:image:width']).toBe(10);
  });
});

describe('helpers', () => {
  it('previewImageMxc accepts only mxc', () => {
    expect(previewImageMxc(pv({ 'og:image': 'mxc://a/b' }))).toBe('mxc://a/b');
    expect(previewImageMxc(pv({ 'og:image': 'https://a/b.png' }))).toBeUndefined();
    expect(previewImageMxc(undefined)).toBeUndefined();
  });

  it('rawBundleEntries keeps well-formed entries', () => {
    expect(
      rawBundleEntries(withBundle([{ matched_url: 'https://example.com/a' }, { x: 1 }])),
    ).toEqual([{ matched_url: 'https://example.com/a' }]);
    expect(rawBundleEntries({})).toBeUndefined();
  });
});
