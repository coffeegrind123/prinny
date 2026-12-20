import { EventEmitter } from 'events';
import { describe, expect, it, vi } from 'vitest';
import { ClientEvent, MatrixClient, MatrixEvent } from 'matrix-js-sdk';
import {
  ELEMENT_WEB_SETTINGS_EVENT,
  readWebSettings,
  subscribeWebSettings,
  writeWebSettings,
} from './elementWebSettings';

const fakeClient = (initial: Record<string, unknown>) => {
  const emitter = new EventEmitter();
  let stored = initial;
  const mx = Object.assign(emitter, {
    getAccountData: () => ({ getContent: () => stored }),
    setAccountData: vi.fn(async () => ({})),
  });
  const deliver = (content: Record<string, unknown>) => {
    stored = content;
    emitter.emit(
      ClientEvent.AccountData,
      new MatrixEvent({ type: ELEMENT_WEB_SETTINGS_EVENT, content }),
    );
  };
  return { mx: mx as unknown as MatrixClient, deliver };
};

describe('elementWebSettings', () => {
  it('holds a write as pending until /sync returns it, for every reader', async () => {
    const { mx, deliver } = fakeClient({ a: 1 });
    const listener = vi.fn();
    subscribeWebSettings(mx, listener);

    await writeWebSettings(mx, { a: 1, b: 2 });
    expect(readWebSettings(mx)).toEqual({ a: 1, b: 2 });
    expect(listener).toHaveBeenCalledTimes(1);

    // A second feature's write starts from the pending content, so it keeps `b`.
    const next = { ...(readWebSettings(mx) as object), c: 3 };
    await writeWebSettings(mx, next);
    expect(mx.setAccountData).toHaveBeenLastCalledWith(ELEMENT_WEB_SETTINGS_EVENT, {
      a: 1,
      b: 2,
      c: 3,
    });

    deliver({ a: 1, b: 2, c: 3, d: 4 });
    expect(readWebSettings(mx)).toEqual({ a: 1, b: 2, c: 3, d: 4 });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('ignores other account data', () => {
    const { mx } = fakeClient({});
    const listener = vi.fn();
    subscribeWebSettings(mx, listener);
    (mx as unknown as EventEmitter).emit(
      ClientEvent.AccountData,
      new MatrixEvent({ type: 'm.direct', content: {} }),
    );
    expect(listener).not.toHaveBeenCalled();
  });

  it('does not keep the write as pending when it fails', async () => {
    const { mx } = fakeClient({ a: 1 });
    vi.mocked(mx.setAccountData).mockRejectedValueOnce(new Error('offline'));
    await expect(writeWebSettings(mx, { a: 2 })).rejects.toThrow('offline');
    expect(readWebSettings(mx)).toEqual({ a: 1 });
  });
});
