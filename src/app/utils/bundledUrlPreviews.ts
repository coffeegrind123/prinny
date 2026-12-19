import { IPreviewUrlResponse } from 'matrix-js-sdk';
import { EncryptedAttachmentInfo } from 'browser-encrypt-attachment';
import { isWebUrl } from './safeUrl';

/**
 * MSC4095 bundled link previews: the sender puts its preview of each link into
 * the message itself, so a reader in an encrypted room needs no /preview_url
 * call (which hands the link to the reader's homeserver).
 *
 * Unstable key, as Element 1.12.30+ and Beeper/mautrix bridges send it:
 *
 *   "com.beeper.linkpreviews": [
 *     { "matched_url": "https://example.com/a",
 *       "og:title": "…", "og:description": "…", "og:url": "…",
 *       "og:image": "mxc://…"                    // unencrypted room
 *       "beeper:image:encryption": EncryptedFile, // encrypted room, instead
 *       "og:image:type": "image/png", "og:image:width": 800,
 *       "og:image:height": 600, "matrix:image:size": 51234 },
 *   ]
 *
 * An entry with only `matched_url` asks the reader to fetch the preview
 * itself. An empty array means the sender removed every preview, and the
 * reader shows none for that message.
 *
 * https://github.com/matrix-org/matrix-spec-proposals/pull/4095
 */
export const BUNDLED_URL_PREVIEWS_KEY = 'com.beeper.linkpreviews';

/** The MSC's EncryptedFile: the attachment info plus the ciphertext's mxc. */
export type BundledEncryptedImage = EncryptedAttachmentInfo & { url: string };

export type BundledUrlPreviewEntry = {
  matched_url: string;
  'og:url'?: string;
  'og:title'?: string;
  'og:description'?: string;
  'og:image'?: string;
  'og:image:type'?: string;
  'og:image:width'?: number;
  'og:image:height'?: number;
  'matrix:image:size'?: number;
  'beeper:image:encryption'?: BundledEncryptedImage;
};

/** What the reader does with one link of a message that carries a bundle. */
export enum BundledPreviewKind {
  /** The sender sent the preview. No request about the link is needed. */
  Full = 'full',
  /** The sender named the link but left the preview to the reader. */
  UrlOnly = 'url-only',
}

export type BundledPreview =
  | {
      kind: BundledPreviewKind.Full;
      /** In the shape the homeserver's /preview_url answers with, for the card. */
      preview: IPreviewUrlResponse;
      /** Set instead of `og:image` when the image was sent encrypted. */
      encryptedImage?: BundledEncryptedImage;
    }
  | { kind: BundledPreviewKind.UrlOnly };

export type MessageBundle =
  /** The sender removed every preview from this message. */
  { optedOut: true } | { optedOut: false; previews: Map<string, BundledPreview> };

// Bounds on what a sender can make the card print. The card truncates for
// display anyway; these stop a hostile event from carrying megabytes of text
// into every render.
const TITLE_MAX = 500;
const DESCRIPTION_MAX = 2000;
const MAX_DIMENSION = 100000;

const MXC_REG = /^mxc:\/\/[^/\s]+\/[^/\s]+$/;
const IMAGE_MIME_REG = /^image\/[a-z0-9.+-]+$/i;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
};

// Element sends numbers; Open Graph tags elsewhere are strings, so a numeric
// string is accepted too.
const dimension = (value: unknown): number | undefined => {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n <= 0 || n > MAX_DIMENSION) {
    return undefined;
  }
  return n;
};

const isMxc = (value: unknown): value is string => typeof value === 'string' && MXC_REG.test(value);

/**
 * The EncryptedFile shape (spec "Sending encrypted attachments"). Anything
 * else is dropped here: a malformed one would only fail later, in decryption.
 */
const encryptedImage = (value: unknown): BundledEncryptedImage | undefined => {
  if (!isRecord(value) || !isMxc(value.url)) {
    return undefined;
  }
  const { key, iv, hashes } = value;
  if (!isRecord(key) || typeof key.k !== 'string' || typeof iv !== 'string') {
    return undefined;
  }
  if (!isRecord(hashes) || typeof hashes.sha256 !== 'string') {
    return undefined;
  }
  return value as unknown as BundledEncryptedImage;
};

const toPreview = (entry: Record<string, unknown>, url: string): BundledPreview => {
  const title = text(entry['og:title'], TITLE_MAX);
  const description = text(entry['og:description'], DESCRIPTION_MAX);
  const encrypted = encryptedImage(entry['beeper:image:encryption']);
  const plainImage = encrypted
    ? undefined
    : isMxc(entry['og:image'])
      ? entry['og:image']
      : undefined;

  if (!title && !description && !encrypted && !plainImage) {
    return { kind: BundledPreviewKind.UrlOnly };
  }

  // The SDK types og:title/og:type/og:url as required; homeservers omit them
  // freely, and the card reads every field as optional.
  const preview = {} as IPreviewUrlResponse;
  // og:title falls back to the link, as Element's reader does, so a bundle
  // with only an image still has something to click.
  preview['og:title'] = title ?? url;
  if (description) {
    preview['og:description'] = description;
  }
  // `og:url` is deliberately not carried over: it is the sender's claim about
  // the canonical page, and the card's links must go where the message text
  // says they go.
  if (plainImage) {
    preview['og:image'] = plainImage;
  }
  if (plainImage || encrypted) {
    const type = text(entry['og:image:type'], 100);
    if (type && IMAGE_MIME_REG.test(type)) {
      preview['og:image:type'] = type;
    }
    const width = dimension(entry['og:image:width']);
    const height = dimension(entry['og:image:height']);
    if (width) {
      preview['og:image:width'] = width;
    }
    if (height) {
      preview['og:image:height'] = height;
    }
  }

  return { kind: BundledPreviewKind.Full, preview, encryptedImage: encrypted };
};

/**
 * Read a message's bundle. `undefined` means the message has none (or a value
 * that is not a list), and the reader previews the links as before.
 *
 * Entries whose `matched_url` is not an http(s) URL are dropped. The first
 * entry for a link wins.
 */
const parseBundle = (content: Record<string, unknown>): MessageBundle | undefined => {
  const raw = content[BUNDLED_URL_PREVIEWS_KEY];
  if (!Array.isArray(raw)) {
    return undefined;
  }
  if (raw.length === 0) {
    return { optedOut: true };
  }

  const previews = new Map<string, BundledPreview>();
  raw.forEach((entry) => {
    if (!isRecord(entry)) {
      return;
    }
    const url = entry.matched_url;
    if (!isWebUrl(url) || previews.has(url)) {
      return;
    }
    previews.set(url, toPreview(entry, url));
  });
  return { optedOut: false, previews };
};

// Keyed by the content object, which the SDK keeps for the life of the event,
// so a re-render hands the cards the same preview objects and they do not
// reload.
const parsed = new WeakMap<object, MessageBundle | undefined>();

export const parseBundledUrlPreviews = (content: unknown): MessageBundle | undefined => {
  if (!isRecord(content)) {
    return undefined;
  }
  if (parsed.has(content)) {
    return parsed.get(content);
  }
  const bundle = parseBundle(content);
  parsed.set(content, bundle);
  return bundle;
};

/**
 * Which links of a message get a card, and in what order.
 *
 * Without a bundle, the links found in the message. With one, the bundle's
 * links in the bundle's order, so a preview the sender removed in its composer
 * stays removed. A bundled link must also be one our extractor found in the
 * message (`urls`): otherwise a sender could attach a card for a link nobody
 * can see, or for one inside a code block, which we never preview.
 */
export const bundledPreviewUrls = (urls: string[], bundle: MessageBundle | undefined): string[] => {
  if (!bundle) {
    return urls;
  }
  if (bundle.optedOut) {
    return [];
  }
  return Array.from(bundle.previews.keys()).filter((url) => urls.includes(url));
};

/** One entry to send, from the homeserver's preview of `url`. */
export const bundleEntryFromPreview = (
  url: string,
  preview: IPreviewUrlResponse | undefined,
  image?: { encrypted: BundledEncryptedImage } | { mxc: string },
): BundledUrlPreviewEntry => {
  const entry: BundledUrlPreviewEntry = { matched_url: url };
  if (!preview) {
    return entry;
  }

  const ogUrl = preview['og:url'];
  if (isWebUrl(ogUrl)) {
    entry['og:url'] = ogUrl;
  }
  const title = text(preview['og:title'], TITLE_MAX);
  if (title) {
    entry['og:title'] = title;
  }
  const description = text(preview['og:description'], DESCRIPTION_MAX);
  if (description) {
    entry['og:description'] = description;
  }
  if (!image) {
    return entry;
  }

  if ('encrypted' in image) {
    entry['beeper:image:encryption'] = image.encrypted;
  } else {
    entry['og:image'] = image.mxc;
  }
  const type = text(preview['og:image:type'], 100);
  if (type) {
    entry['og:image:type'] = type;
  }
  const width = dimension(preview['og:image:width']);
  const height = dimension(preview['og:image:height']);
  const size = dimension(preview['matrix:image:size']);
  if (width) {
    entry['og:image:width'] = width;
  }
  if (height) {
    entry['og:image:height'] = height;
  }
  if (size) {
    entry['matrix:image:size'] = size;
  }
  return entry;
};

/** The `og:image` of a homeserver preview, when it is one of the server's own mxc URIs. */
export const previewImageMxc = (preview: IPreviewUrlResponse | undefined): string | undefined => {
  const image = preview?.['og:image'];
  return isMxc(image) ? image : undefined;
};

/** The raw entries of a message's bundle, for an edit to carry over. */
export const rawBundleEntries = (content: unknown): BundledUrlPreviewEntry[] | undefined => {
  if (!isRecord(content)) {
    return undefined;
  }
  const raw = content[BUNDLED_URL_PREVIEWS_KEY];
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw.filter(
    (entry): entry is BundledUrlPreviewEntry => isRecord(entry) && isWebUrl(entry.matched_url),
  );
};
