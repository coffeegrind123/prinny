import { describe, expect, it } from 'vitest';
import type { MatrixClient } from 'matrix-js-sdk';
import { MAX_MXC_IMAGES_PER_MESSAGE, sanitizeCustomHtml } from './sanitize';
import { mxcUrlToHttp } from './matrix';

const images = (count: number) =>
  Array.from({ length: count }, (_, i) => `<img src="mxc://example.org/m${i}">`).join('');
const countImgs = (html: string) => (html.match(/<img /g) ?? []).length;

describe('mxc images in one message', () => {
  it('keeps every image up to the limit', () => {
    expect(countImgs(sanitizeCustomHtml(images(MAX_MXC_IMAGES_PER_MESSAGE)))).toBe(
      MAX_MXC_IMAGES_PER_MESSAGE,
    );
  });

  it('drops the images beyond it, so a small event cannot request hundreds of files', () => {
    const html = sanitizeCustomHtml(images(300));
    expect(countImgs(html)).toBe(MAX_MXC_IMAGES_PER_MESSAGE);
    expect(html).toContain('mxc://example.org/m0"');
    expect(html).not.toContain(`mxc://example.org/m${MAX_MXC_IMAGES_PER_MESSAGE}"`);
  });

  it('counts each message on its own', () => {
    sanitizeCustomHtml(images(300));
    expect(countImgs(sanitizeCustomHtml(images(5)))).toBe(5);
  });
});

describe('mxcUrlToHttp thumbnails', () => {
  const mx = {
    baseUrl: 'https://hs.example.org',
    mxcUrlToHttp: () => 'https://hs.example.org/sdk-url',
  } as unknown as MatrixClient;

  it('asks for an animated thumbnail when told to', () => {
    const url = new URL(
      mxcUrlToHttp(mx, 'mxc://a.org/x', true, 600, 600, 'scale', undefined, undefined, true) ?? '',
    );
    expect(url.pathname).toBe('/_matrix/client/v1/media/thumbnail/a.org/x');
    expect(url.searchParams.get('animated')).toBe('true');
    expect(url.searchParams.get('width')).toBe('600');
  });

  it('leaves other requests to the SDK as before', () => {
    expect(mxcUrlToHttp(mx, 'mxc://a.org/x', true)).toBe('https://hs.example.org/sdk-url');
  });
});
