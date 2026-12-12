import { describe, expect, it } from 'vitest';
import {
  FALLBACK_MIMETYPE,
  getBlobSafeMimeType,
  getImageSafeMimeType,
  getReadableMimeTypeByExt,
} from './mimeTypes';

describe('image MIME types', () => {
  it('keeps JPEG XL as an image rather than an opaque file', () => {
    expect(getBlobSafeMimeType('image/jxl')).toBe('image/jxl');
    expect(getImageSafeMimeType('image/jxl')).toBe('image/jxl');
  });

  it('still collapses script-bearing images to the fallback', () => {
    expect(getImageSafeMimeType('image/svg+xml')).toBe(FALLBACK_MIMETYPE);
  });
});

describe('readable source files by extension', () => {
  it('finds a known source extension', () => {
    expect(getReadableMimeTypeByExt('main.ts')).toBe('text/typescript');
  });

  it.each(['x.constructor', 'x.toString', 'x.__proto__', 'x.hasOwnProperty'])(
    'is not fooled by an inherited property name in %s',
    (name) => {
      expect(getReadableMimeTypeByExt(name)).toBeUndefined();
    },
  );
});
