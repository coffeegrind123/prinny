import { useCallback, useEffect, useRef, useState } from 'react';
import { MediaLoader, mediaCache } from '../utils/mediaCache';
import { AsyncState, AsyncStatus } from './useAsyncCallback';

type MediaState = AsyncState<string, Error>;

/**
 * An object URL for media that has to be fetched, shared through `mediaCache`.
 *
 * `key` says which file `load` fetches; without one nothing is fetched and the
 * state stays Idle. A file the cache already holds is there in the first
 * render, so a picture opened from the chat never shows a loading state.
 */
export const useCachedMedia = (
  key: string | undefined,
  load: MediaLoader,
): [MediaState, () => void] => {
  const [settled, setSettled] = useState<{ key: string; state: MediaState }>();
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!key) {
      return undefined;
    }
    let current = true;
    const settle = (state: MediaState) => {
      if (current) {
        setSettled({ key, state });
      }
    };
    const lease = mediaCache.acquire(key, (signal) => loadRef.current(signal));
    lease.url.then(
      (data) => settle({ status: AsyncStatus.Success, data }),
      (error: Error) => settle({ status: AsyncStatus.Error, error }),
    );
    return () => {
      current = false;
      // The URL may be revoked from here on, so it must not be shown again if
      // the same key comes back.
      setSettled(undefined);
      lease.release();
    };
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  if (!key) {
    return [{ status: AsyncStatus.Idle }, retry];
  }
  if (settled?.key === key) {
    return [settled.state, retry];
  }
  const ready = mediaCache.peek(key);
  return [
    ready ? { status: AsyncStatus.Success, data: ready } : { status: AsyncStatus.Loading },
    retry,
  ];
};
