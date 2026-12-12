import { describe, expect, it } from 'vitest';
import { FALLBACK_MIMETYPE, getBlobSafeMimeType, getImageSafeMimeType } from './mimeTypes';

describe('image MIME types', () => {
  it('keeps JPEG XL as an image rather than an opaque file', () => {
    expect(getBlobSafeMimeType('image/jxl')).toBe('image/jxl');
    expect(getImageSafeMimeType('image/jxl')).toBe('image/jxl');
  });

  it('still collapses script-bearing images to the fallback', () => {
    expect(getImageSafeMimeType('image/svg+xml')).toBe(FALLBACK_MIMETYPE);
  });
});
