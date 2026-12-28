import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Room } from 'matrix-js-sdk';
import { filesToUploadItems } from './uploadItems';

const encryptedRoom = { hasEncryptionStateEvent: () => true } as Room;

const trackedFile = (name: string, reads: { now: number; max: number }) => {
  const file = new File(['data'], name, { type: 'text/plain' });
  file.arrayBuffer = async () => {
    reads.now += 1;
    reads.max = Math.max(reads.max, reads.now);
    await new Promise((resolve) => {
      setTimeout(resolve, 1);
    });
    reads.now -= 1;
    return new ArrayBuffer(4);
  };
  return file;
};

describe('filesToUploadItems', () => {
  // browser-encrypt-attachment looks for WebCrypto on `window`.
  beforeAll(() => {
    vi.stubGlobal('window', globalThis);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('names a file it could not encrypt and keeps the others in order', async () => {
    const reads = { now: 0, max: 0 };
    const broken = new File(['data'], 'broken.txt', { type: 'text/plain' });
    broken.arrayBuffer = async () => {
      throw new DOMException('gone', 'NotReadableError');
    };
    const { items, failed } = await filesToUploadItems(encryptedRoom, [
      trackedFile('a.txt', reads),
      broken,
      trackedFile('b.txt', reads),
    ]);
    expect(items.map((item) => item.file.name)).toEqual(['a.txt', 'b.txt']);
    expect(items.every((item) => item.encInfo)).toBe(true);
    expect(failed.map((file) => file.name)).toEqual(['broken.txt']);
  });

  it('reads one file at a time', async () => {
    const reads = { now: 0, max: 0 };
    await filesToUploadItems(
      encryptedRoom,
      ['a', 'b', 'c', 'd'].map((name) => trackedFile(`${name}.txt`, reads)),
    );
    expect(reads.max).toBe(1);
  });
});
