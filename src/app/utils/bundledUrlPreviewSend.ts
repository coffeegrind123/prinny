import { IPreviewUrlResponse, MatrixClient } from 'matrix-js-sdk';
import { EncryptedAttachmentInfo } from 'browser-encrypt-attachment';
import {
  BundledEncryptedImage,
  BundledUrlPreviewEntry,
  bundleEntryFromPreview,
  previewImageMxc,
} from './bundledUrlPreviews';
import { downloadMedia, encryptFile, mxcUrlToHttp } from './matrix';
import { getHomeserverUrlPreview } from './homeserverUrlPreview';

/**
 * The image in an encrypted room's bundle has to be a copy the sender
 * encrypted and uploaded itself: the homeserver's own `og:image` mxc is
 * plaintext media, and fetching it would tell the reader's server which link
 * was previewed. Larger images go without one rather than delay the message.
 */
export const BUNDLE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

/** How long a send waits for a preview that is still loading. */
export const BUNDLE_PREVIEW_WAIT_MS = 2500;
/** How long a send waits for an encrypted image that is still uploading. */
export const BUNDLE_IMAGE_WAIT_MS = 8000;

export type BundleImage = { encrypted: BundledEncryptedImage } | { mxc: string };

/** Resolves to `undefined` after `ms`, so a slow step cannot hold a message back. */
export const withDeadline = <T>(promise: Promise<T>, ms: number): Promise<T | undefined> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(undefined);
      },
    );
  });

/** A preview image encrypted in memory, ready to upload when the message is sent. */
export type EncryptedPreviewImage = { file: File; encInfo: EncryptedAttachmentInfo };

/**
 * Download the homeserver's copy of a preview image and encrypt it. Done while
 * the user is still typing, so sending only has to upload the ciphertext.
 * Nothing is uploaded here: a link deleted before sending leaves no orphan
 * media behind. Resolves to `undefined` when there is nothing to send.
 */
export const encryptPreviewImage = async (
  mx: MatrixClient,
  mxc: string,
  useAuthentication: boolean,
): Promise<EncryptedPreviewImage | undefined> => {
  const httpUrl = mxcUrlToHttp(mx, mxc, useAuthentication);
  if (!httpUrl) {
    return undefined;
  }
  const blob = await downloadMedia(httpUrl);
  if (blob.size === 0 || blob.size > BUNDLE_IMAGE_MAX_BYTES) {
    return undefined;
  }
  const { encInfo, file } = await encryptFile(blob);
  return { file, encInfo };
};

/** Upload an encrypted preview image; the result is the bundle's EncryptedFile. */
export const uploadEncryptedPreviewImage = async (
  mx: MatrixClient,
  image: EncryptedPreviewImage,
): Promise<BundledEncryptedImage | undefined> => {
  const upload = await mx.uploadContent(image.file, {
    type: 'application/octet-stream',
    includeFilename: false,
  });
  if (!upload.content_uri) {
    return undefined;
  }
  return { ...image.encInfo, url: upload.content_uri };
};

/**
 * Get the image for one preview ready, in the form the room needs. Returns
 * the step that finishes it at send time: nothing for an unencrypted room,
 * where the homeserver's mxc goes as it is; the upload for an encrypted one.
 */
export const prepareBundleImage = async (
  mx: MatrixClient,
  preview: IPreviewUrlResponse,
  encryptedRoom: boolean,
  useAuthentication: boolean,
): Promise<(() => Promise<BundleImage | undefined>) | undefined> => {
  const mxc = previewImageMxc(preview);
  if (!mxc) {
    return undefined;
  }
  if (!encryptedRoom) {
    return async () => ({ mxc });
  }
  const encrypted = await encryptPreviewImage(mx, mxc, useAuthentication);
  if (!encrypted) {
    return undefined;
  }
  let upload: Promise<BundleImage | undefined> | undefined;
  // One upload per prepared image, however many sends ask for it.
  return () => {
    upload ??= uploadEncryptedPreviewImage(mx, encrypted).then((file) =>
      file ? { encrypted: file } : undefined,
    );
    return upload;
  };
};

/** What the sender's client knows about one link when the message is sent. */
export type BundleSource = {
  /** The homeserver's preview, or `undefined` if it failed or is not there yet. */
  preview: Promise<IPreviewUrlResponse | undefined>;
  /** The prepared image, started as soon as the preview arrived; call to finish it. */
  image: Promise<(() => Promise<BundleImage | undefined>) | undefined>;
};

/**
 * The `com.beeper.linkpreviews` value for a message.
 *
 * - No links: `undefined`, and the key is left out.
 * - Every link removed by the sender: `[]`, which tells readers to show no
 *   previews.
 * - Otherwise one entry per kept link, in message order. A link whose preview
 *   failed or did not arrive in time goes as `matched_url` only, which asks
 *   readers to preview it themselves; sending nothing for it would hide it.
 */
export const buildUrlPreviewBundle = async (
  urls: string[],
  removed: ReadonlySet<string>,
  source: (url: string) => BundleSource | undefined,
): Promise<BundledUrlPreviewEntry[] | undefined> => {
  if (urls.length === 0) {
    return undefined;
  }
  const kept = urls.filter((url) => !removed.has(url));
  return Promise.all(
    kept.map(async (url) => {
      const src = source(url);
      if (!src) {
        return bundleEntryFromPreview(url, undefined);
      }
      const preview = await withDeadline(src.preview, BUNDLE_PREVIEW_WAIT_MS);
      if (!preview) {
        return bundleEntryFromPreview(url, undefined);
      }
      const image = await withDeadline(
        src.image.then((finish) => finish?.()),
        BUNDLE_IMAGE_WAIT_MS,
      );
      return bundleEntryFromPreview(url, preview, image);
    }),
  );
};

/**
 * Start fetching one link's preview, and its image as soon as the preview
 * arrives. `preview` rejects when the homeserver has none; the source's own
 * promises never reject.
 */
export const createBundleSource = (
  mx: MatrixClient,
  url: string,
  encryptedRoom: boolean,
  useAuthentication: boolean,
): { source: BundleSource; preview: Promise<IPreviewUrlResponse> } => {
  const preview = getHomeserverUrlPreview(mx, url, Date.now());
  return {
    preview,
    source: {
      preview: preview.catch(() => undefined),
      image: preview
        .then((data) => prepareBundleImage(mx, data, encryptedRoom, useAuthentication))
        .catch((err) => {
          if (encryptedRoom) {
            console.warn('Link preview image could not be prepared', url, err);
          }
          return undefined;
        }),
    },
  };
};

/**
 * The bundle of an edited message (it goes in `m.new_content`).
 *
 * Links the original message bundled keep their entries as they were, so an
 * encrypted image is not uploaded twice and a preview the sender removed
 * stays removed (a link of the original with no entry is left out again).
 * Links new to the edit are previewed by `fetchNew`, or sent as `matched_url`
 * only when previews are not being sent. An original without a bundle gets
 * one only when previews are being sent.
 */
export const bundleForEdit = async (
  newUrls: string[],
  oldUrls: string[],
  prev: BundledUrlPreviewEntry[] | undefined,
  fetchNew: ((urls: string[]) => Promise<BundledUrlPreviewEntry[] | undefined>) | undefined,
): Promise<BundledUrlPreviewEntry[] | undefined> => {
  if (newUrls.length === 0 || (!prev && !fetchNew)) {
    return undefined;
  }
  const prevByUrl = new Map((prev ?? []).map((entry) => [entry.matched_url, entry]));
  const fresh = prev ? newUrls.filter((url) => !oldUrls.includes(url)) : newUrls;

  let fetched: BundledUrlPreviewEntry[] = [];
  if (fresh.length > 0) {
    fetched = (fetchNew && (await fetchNew(fresh))) || fresh.map((url) => ({ matched_url: url }));
  }
  const fetchedByUrl = new Map(fetched.map((entry) => [entry.matched_url, entry]));

  return newUrls.flatMap((url) => {
    const entry = prevByUrl.get(url) ?? fetchedByUrl.get(url);
    return entry ? [entry] : [];
  });
};
