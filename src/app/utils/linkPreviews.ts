import { testMatrixTo } from '../plugins/matrix-to';
import { BundledPreview, bundledPreviewUrls, parseBundledUrlPreviews } from './bundledUrlPreviews';
import { URL_REG } from './regex';

// Each link is a homeserver /preview_url request and often a third-party fetch,
// so a message pasting dozens of links stops at the first few (upstream 7ace8789).
const MAX_MESSAGE_PREVIEWS = 6;

const MAX_TILES = 12;

/** One link of a message that gets a preview. */
export type PreviewLink = {
  url: string;
  /** The sender's MSC4095 preview of this link. */
  bundled?: BundledPreview;
  /** False when this room shows only sent previews: never ask the homeserver. */
  homeserverPreview: boolean;
};

/** A `PreviewLink` and the message it came from. */
export type SentPreviewLink = PreviewLink & { ts: number; eventId?: string };

type BundleOptions = {
  readBundled: boolean;
  /** Links without a sent preview get no homeserver request. */
  bundledOnly: boolean;
};

/**
 * Which of a message's links get a preview, in order.
 *
 * MSC4095: a bundle decides which links get a card and supplies their data. The
 * dedicated embeds (YouTube, X, Bluesky, ...) still own their links; a bundle
 * only stands in for the homeserver's /preview_url answer.
 */
export const messagePreviewLinks = (
  content: unknown,
  urls: string[],
  { readBundled, bundledOnly }: BundleOptions,
): PreviewLink[] => {
  const bundle = readBundled ? parseBundledUrlPreviews(content) : undefined;
  return bundledPreviewUrls(urls, bundle)
    .filter((url) => !testMatrixTo(url))
    .slice(0, MAX_MESSAGE_PREVIEWS)
    .map((url) => ({
      url,
      bundled: bundle && !bundle.optedOut ? bundle.previews.get(url) : undefined,
      homeserverPreview: !bundledOnly,
    }));
};

/** True for a message that is links and nothing else. */
export const isLinkOnlyBody = (body: string): boolean => {
  const rest = body.replace(URL_REG, '');
  return rest.length < body.length && rest.trim() === '';
};

/**
 * The links each message of a back-to-back run draws, by event id: the last
 * message has all of them and the others none. Messages outside a run are left
 * out and draw their own.
 *
 * `linksOf` answers undefined for a message that cannot be in a run, and
 * `joinsPrevious` says whether the timeline groups a row with the one above.
 */
export const buildLinkRuns = <Row, Link>(
  rows: Row[],
  idOf: (row: Row) => string,
  linksOf: (row: Row) => Link[] | undefined,
  joinsPrevious: (row: Row) => boolean,
): Map<string, Link[]> => {
  const result = new Map<string, Link[]>();
  let ids: string[] = [];
  let links: Link[] = [];

  const endRun = () => {
    if (ids.length > 1) {
      ids.forEach((id, index) => result.set(id, index === ids.length - 1 ? links : []));
    }
    ids = [];
    links = [];
  };

  rows.forEach((row) => {
    const rowLinks = linksOf(row);
    if (!rowLinks || !joinsPrevious(row)) {
      endRun();
    }
    if (rowLinks) {
      ids.push(idOf(row));
      links = links.concat(rowLinks);
    }
  });
  endRun();
  return result;
};

/** The same arrangement `MGallery` uses for a message with several pictures. */
export const tileColumns = (count: number, narrow: boolean): number =>
  narrow || count === 2 || count === 4 ? 2 : 3;

export const visibleTiles = (count: number): { shown: number; hidden: number } =>
  count <= MAX_TILES
    ? { shown: count, hidden: 0 }
    : { shown: MAX_TILES - 1, hidden: count - MAX_TILES + 1 };
