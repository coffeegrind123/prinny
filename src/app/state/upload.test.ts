import { describe, expect, it } from 'vitest';
import { createStore } from 'jotai';
import { MatrixClient, UploadOpts, UploadResponse } from 'matrix-js-sdk';
import { createUploadAtom, queueUpload, UploadLoading, UploadStatus } from './upload';

const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const setup = (count: number) => {
  const started: { name: string; finish: () => void }[] = [];
  const mx = {
    uploadContent: (file: File, opts: UploadOpts) =>
      new Promise<UploadResponse>((resolve, reject) => {
        opts.abortController?.signal.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        );
        started.push({
          name: file.name,
          finish: () => resolve({ content_uri: `mxc://hs/${file.name}` }),
        });
      }),
  } as unknown as MatrixClient;

  const store = createStore();
  const atoms = Array.from({ length: count }, (_, i) =>
    createUploadAtom(new File(['x'], `${i}.jpg`)),
  );
  const start = () =>
    atoms.map((uploadAtom, i) =>
      queueUpload(mx, new File(['x'], `${i}.jpg`), {
        onUpdate: (update) => store.set(uploadAtom, update),
        onProgress: () => undefined,
      }),
    );
  return { started, store, atoms, start };
};

const names = (started: { name: string }[]) => started.map(({ name }) => name);

describe('queueUpload', () => {
  // The SDK gives an upload 30 s without progress from the moment it is asked for, and a browser
  // holds back requests past six per host, so asking for all of them at once timed the rest out.
  it('asks for three uploads at a time and starts the next as one ends', async () => {
    const { started, store, atoms, start } = setup(5);
    const all = start();
    await flush();
    expect(names(started)).toEqual(['0.jpg', '1.jpg', '2.jpg']);
    expect(atoms.map((a) => store.get(a).status)).toEqual(Array(5).fill(UploadStatus.Loading));

    started[1].finish();
    await flush();
    expect(names(started)).toEqual(['0.jpg', '1.jpg', '2.jpg', '3.jpg']);
    expect(store.get(atoms[1]).status).toBe(UploadStatus.Success);

    started[0].finish();
    started[2].finish();
    await flush();
    started[3].finish();
    started[4].finish();
    await Promise.all(all);
    expect(atoms.map((a) => store.get(a).status)).toEqual(Array(5).fill(UploadStatus.Success));
  });

  it('never starts a waiting upload that was cancelled, and frees the place of a running one', async () => {
    const { started, store, atoms, start } = setup(5);
    const all = start();
    await flush();
    const cancel = (i: number) => (store.get(atoms[i]) as UploadLoading).abortController.abort();

    cancel(3);
    cancel(0);
    await flush();
    expect(names(started)).toEqual(['0.jpg', '1.jpg', '2.jpg', '4.jpg']);

    started.forEach(({ finish }) => finish());
    await Promise.all(all);
  });
});
