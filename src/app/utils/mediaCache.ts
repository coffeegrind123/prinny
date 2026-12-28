import { EncryptedAttachmentInfo } from 'browser-encrypt-attachment';

/**
 * Fetched and decrypted media, shared by everything that shows the same file.
 *
 * The timeline, the gallery grid and the full-screen viewer each used to
 * download and decrypt their own copy, so opening a picture that was already on
 * screen waited for the whole file again. Here a file has one blob and one
 * object URL while anything holds a lease on it, and stays for a while after:
 *
 *   acquire ──► loading ──► held ──(last release)──► idle ──► evicted
 *                  │                                  │
 *                  └─(last release)─► aborted         └─(acquire)─► held
 *
 * It lives in memory only, and every logout and account switch reloads the
 * page, so nothing decrypted outlives the session that could read it.
 */

/** Total size of the files kept with nothing showing them. */
export const MAX_IDLE_BYTES = 64 * 1024 * 1024;

export type MediaLoader = (signal: AbortSignal) => Promise<Blob>;

export type MediaLease = {
  /** Resolves with the object URL, valid until `release`. */
  url: Promise<string>;
  release: () => void;
};

type Entry = {
  leases: number;
  abort: AbortController;
  url: Promise<string>;
  loaded?: { url: string; bytes: number };
};

export const createMediaCache = (maxIdleBytes: number = MAX_IDLE_BYTES) => {
  const entries = new Map<string, Entry>();
  // Least recently released first: a Map keeps insertion order.
  const idle = new Map<string, Entry>();
  let idleBytes = 0;

  const forget = (key: string, entry: Entry): void => {
    if (entries.get(key) === entry) {
      entries.delete(key);
    }
  };

  const evict = (): void => {
    for (const [key, entry] of idle) {
      if (idleBytes <= maxIdleBytes) {
        return;
      }
      idle.delete(key);
      forget(key, entry);
      if (entry.loaded) {
        idleBytes -= entry.loaded.bytes;
        URL.revokeObjectURL(entry.loaded.url);
      }
    }
  };

  const settleUnused = (key: string, entry: Entry): void => {
    if (entry.leases > 0 || idle.has(key)) {
      return;
    }
    if (!entry.loaded) {
      forget(key, entry);
      entry.abort.abort();
      return;
    }
    idle.set(key, entry);
    idleBytes += entry.loaded.bytes;
    evict();
  };

  const start = (key: string, load: MediaLoader): Entry => {
    const abort = new AbortController();
    const entry: Entry = {
      leases: 0,
      abort,
      url: load(abort.signal).then(
        (blob) => {
          // A loader that ignores the signal can still finish after its entry
          // was dropped; an object URL made then would never be revoked.
          abort.signal.throwIfAborted();
          const url = URL.createObjectURL(blob);
          entry.loaded = { url, bytes: blob.size };
          return url;
        },
        (error: unknown) => {
          // Not remembered: the next acquire, such as Retry, asks again.
          forget(key, entry);
          throw error;
        },
      ),
    };
    // Every holder may have gone by the time it fails.
    entry.url.catch(() => undefined);
    entries.set(key, entry);
    return entry;
  };

  return {
    /** The object URL when the file is already here, for showing it in the first render. */
    peek: (key: string): string | undefined => entries.get(key)?.loaded?.url,

    acquire: (key: string, load: MediaLoader): MediaLease => {
      const entry = entries.get(key) ?? start(key, load);
      entry.leases += 1;
      if (idle.delete(key) && entry.loaded) {
        idleBytes -= entry.loaded.bytes;
      }

      let released = false;
      return {
        url: entry.url,
        release: () => {
          if (released) {
            return;
          }
          released = true;
          entry.leases -= 1;
          // Deferred, so that one component unmounting and another mounting in
          // the same commit hand the download over instead of restarting it.
          queueMicrotask(() => settleUnused(key, entry));
        },
      };
    },
  };
};

export const mediaCache = createMediaCache();

/**
 * Identifies an attachment by its address and by how it is decrypted.
 *
 * The key, IV and hash belong in it: any event can point at any media id, and
 * one with the wrong key or hash must fail its own integrity check rather than
 * be shown the file a correct event already decrypted.
 */
export const attachmentCacheKey = (
  mediaUrl: string,
  mimeType: string,
  encInfo?: EncryptedAttachmentInfo,
): string =>
  JSON.stringify([
    mediaUrl,
    mimeType,
    encInfo ? [encInfo.key?.k, encInfo.iv, encInfo.hashes?.sha256] : null,
  ]);
