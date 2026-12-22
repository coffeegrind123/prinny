import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSharedFile } from './share-target';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));

const chunk = (bytes: number[], done: boolean) => ({
  name: 'clip.mp4',
  mime: 'video/mp4',
  base64: btoa(String.fromCharCode(...bytes)),
  done,
});

describe('readSharedFile', () => {
  afterEach(() => {
    invoke.mockReset();
  });

  it('joins every chunk, in order, into one file', async () => {
    invoke
      .mockResolvedValueOnce(chunk([0, 1, 255], false))
      .mockResolvedValueOnce(chunk([128, 7], false))
      .mockResolvedValueOnce(chunk([], true));

    const file = await readSharedFile('s1');

    expect(file.name).toBe('clip.mp4');
    expect(file.type).toBe('video/mp4');
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([0, 1, 255, 128, 7]);
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(invoke).toHaveBeenCalledWith('plugin:share-target|read_shared_file', { token: 's1' });
  });

  it('rejects when a later chunk fails, rather than returning a truncated file', async () => {
    invoke
      .mockResolvedValueOnce(chunk([1, 2], false))
      .mockRejectedValueOnce(new Error('could not read the shared file'));

    await expect(readSharedFile('s1')).rejects.toThrow('could not read');
  });
});
