import { IPreviewUrlResponse, MatrixClient } from 'matrix-js-sdk';
import { clearFailure, isBackedOff, recordFailure } from './requestBackoff';

/**
 * The key js-sdk caches a preview under in `urlPreviewCache` (see `MatrixClient.getUrlPreview`):
 * the timestamp bucketed to the minute, then the URL without its fragment. The format is SDK
 * internal, so a test pins it against the real client.
 */
export const sdkPreviewCacheKey = (url: string, ts: number): string => {
  const parsed = new URL(url);
  parsed.hash = '';
  return `${Math.floor(ts / 60000) * 60000}_${parsed.toString()}`;
};

/**
 * The homeserver's preview of a link. js-sdk keeps every preview promise, a rejected one too, for
 * the life of the client, so a preview that failed while the server restarted stayed failed until
 * the app restarted. A failure is dropped from that cache and backed off (30 s, doubling to 10
 * min) so the same link is not asked again on every remount.
 */
export const getHomeserverUrlPreview = async (
  mx: MatrixClient,
  url: string,
  ts: number,
): Promise<IPreviewUrlResponse> => {
  const backoffKey = `preview:${url}`;
  if (isBackedOff(backoffKey)) {
    throw new Error('Link preview failed a moment ago');
  }
  try {
    const preview = await mx.getUrlPreview(url, ts);
    clearFailure(backoffKey);
    return preview;
  } catch (err) {
    recordFailure(backoffKey);
    try {
      delete mx.urlPreviewCache[sdkPreviewCacheKey(url, ts)];
    } catch {
      // Not a parsable URL, so the SDK cached nothing either.
    }
    throw err;
  }
};
