import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { IPreviewUrlResponse, Room } from 'matrix-js-sdk';
import { useMatrixClient } from './useMatrixClient';
import { useMediaAuthentication } from './useMediaAuthentication';
import { extractPreviewUrls } from '../utils/messageUrls';
import { testMatrixTo } from '../plugins/matrix-to';
import { BundledUrlPreviewEntry } from '../utils/bundledUrlPreviews';
import {
  BundleSource,
  buildUrlPreviewBundle,
  createBundleSource,
} from '../utils/bundledUrlPreviewSend';

/** Readers show at most this many cards per message, so no more are bundled. */
export const MAX_BUNDLED_PREVIEWS = 6;

/** Typing pause before the composer looks for links again. */
const COMPOSER_PREVIEW_DELAY_MS = 600;

/** Previews kept for links no longer in the composer, so retyping one is free. */
const SOURCE_CACHE_SIZE = 50;

export enum ComposerPreviewStatus {
  Loading = 'loading',
  Loaded = 'loaded',
  Failed = 'failed',
}

export type ComposerUrlPreview = {
  url: string;
  status: ComposerPreviewStatus;
  preview?: IPreviewUrlResponse;
};

type SourceEntry = {
  source: BundleSource;
  status: ComposerPreviewStatus;
  preview?: IPreviewUrlResponse;
};

/** The links a message would bundle: what readers would preview, in order. */
export const bundleUrlsOf = (body: string, formattedBody?: string): string[] =>
  extractPreviewUrls(body, formattedBody)
    .filter((url) => !testMatrixTo(url))
    .slice(0, MAX_BUNDLED_PREVIEWS);

export type ComposerUrlPreviews = {
  /** The previews to show above the composer, without the removed ones. */
  previews: ComposerUrlPreview[];
  /**
   * Call on every edit; looks for links after a typing pause. `read` turns
   * the editor into a message then, not on every keystroke.
   */
  update: (read: () => { body: string; formattedBody?: string }) => void;
  /** Leave this link's preview out of the message. */
  remove: (url: string) => void;
  /**
   * The bundle for a message about to be sent, and clears the strip. Returns
   * `undefined` when previews are not being sent (setting off, or no
   * previews in this room), so the caller sends as it always has.
   */
  takeBundle: (
    body: string,
    formattedBody?: string,
  ) => Promise<BundledUrlPreviewEntry[] | undefined> | undefined;
  /** Clear the strip without sending. */
  reset: () => void;
};

/**
 * MSC4095 previews for the composer: fetched while the user types, shown
 * above the input with a remove button each, and turned into the message's
 * `com.beeper.linkpreviews` on send.
 *
 * `enabled` is the send setting AND the room's own preview switch: a room
 * where the user does not preview links does not get them fetched for
 * sending either. In an encrypted room each preview image is downloaded and
 * encrypted as soon as its preview arrives, and uploaded when the message is
 * sent (see `prepareBundleImage`).
 */
export const useComposerUrlPreviews = (room: Room, enabled: boolean): ComposerUrlPreviews => {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const encrypted = room.hasEncryptionStateEvent();

  const sourcesRef = useRef(new Map<string, SourceEntry>());
  const timerRef = useRef<number | undefined>(undefined);
  const [urls, setUrls] = useState<string[]>([]);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [loads, rerender] = useReducer((n: number) => n + 1, 0);

  // A preview fetched for one room's encryption state is no use in another.
  useEffect(() => {
    sourcesRef.current = new Map();
    window.clearTimeout(timerRef.current);
    setUrls([]);
    setRemoved(new Set());
  }, [room.roomId, encrypted, enabled]);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const ensureSource = useCallback(
    (url: string): SourceEntry => {
      const sources = sourcesRef.current;
      const existing = sources.get(url);
      if (existing) {
        // Re-insert, so the cache below evicts the least recently typed link.
        sources.delete(url);
        sources.set(url, existing);
        return existing;
      }

      const { source, preview } = createBundleSource(mx, url, encrypted, useAuthentication);
      const entry: SourceEntry = { status: ComposerPreviewStatus.Loading, source };
      preview.then(
        (data) => {
          entry.status = ComposerPreviewStatus.Loaded;
          entry.preview = data;
          rerender();
        },
        () => {
          entry.status = ComposerPreviewStatus.Failed;
          rerender();
        },
      );

      sources.set(url, entry);
      while (sources.size > SOURCE_CACHE_SIZE) {
        const oldest = sources.keys().next().value;
        if (oldest === undefined) {
          break;
        }
        sources.delete(oldest);
      }
      return entry;
    },
    [mx, encrypted, useAuthentication],
  );

  const update = useCallback(
    (read: () => { body: string; formattedBody?: string }) => {
      if (!enabled) {
        return;
      }
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        const { body, formattedBody } = read();
        const next = bundleUrlsOf(body, formattedBody);
        next.forEach(ensureSource);
        setUrls(next);
        // A removed link that was deleted and typed again gets its preview back.
        setRemoved((prev) => {
          const kept = new Set([...prev].filter((url) => next.includes(url)));
          return kept.size === prev.size ? prev : kept;
        });
      }, COMPOSER_PREVIEW_DELAY_MS);
    },
    [enabled, ensureSource],
  );

  const remove = useCallback((url: string) => {
    setRemoved((prev) => new Set([...prev, url]));
  }, []);

  const reset = useCallback(() => {
    window.clearTimeout(timerRef.current);
    setUrls([]);
    setRemoved(new Set());
  }, []);

  const takeBundle = useCallback(
    (body: string, formattedBody?: string) => {
      if (!enabled) {
        return undefined;
      }
      const messageUrls = bundleUrlsOf(body, formattedBody);
      const removedNow = removed;
      reset();
      if (messageUrls.length === 0) {
        return undefined;
      }
      messageUrls.forEach(ensureSource);
      return buildUrlPreviewBundle(
        messageUrls,
        removedNow,
        (url) => sourcesRef.current.get(url)?.source,
      );
    },
    [enabled, removed, reset, ensureSource],
  );

  // `loads` counts settled previews: the entries are mutated in place.
  const previews = useMemo((): ComposerUrlPreview[] => {
    if (!enabled) {
      return [];
    }
    return urls
      .filter((url) => !removed.has(url))
      .map((url) => {
        const entry = sourcesRef.current.get(url);
        return {
          url,
          status: entry?.status ?? ComposerPreviewStatus.Loading,
          preview: entry?.preview,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, urls, removed, loads]);

  return useMemo(
    () => ({ previews, update, remove, takeBundle, reset }),
    [previews, update, remove, takeBundle, reset],
  );
};
