import { useEffect, useState } from 'react';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { decryptFile, downloadEncryptedMedia, mxcUrlToHttp } from '../../utils/matrix';
import { BundledEncryptedImage } from '../../utils/bundledUrlPreviews';

/**
 * The decrypted image of an MSC4095 bundled preview, as an object URL.
 *
 * `undefined` while it loads, when there is none, and when it cannot be
 * decrypted; the card then renders without an image. The download goes to
 * the homeserver's media repository by an opaque mxc, so it says nothing
 * about which link was previewed. Only call this where media may load: the
 * gated card does not mount the full card otherwise.
 */
export const useBundledImage = (
  image: BundledEncryptedImage | undefined,
  type: string | undefined,
): string | undefined => {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const [objectUrl, setObjectUrl] = useState<string>();
  const mxc = image?.url;

  useEffect(() => {
    setObjectUrl(undefined);
    if (!image || !mxc) {
      return undefined;
    }
    const httpUrl = mxcUrlToHttp(mx, mxc, useAuthentication);
    if (!httpUrl) {
      return undefined;
    }

    let alive = true;
    let created: string | undefined;
    downloadEncryptedMedia(httpUrl, (buf) => decryptFile(buf, type ?? '', image))
      .then((blob) => {
        if (!alive) {
          return;
        }
        created = URL.createObjectURL(blob);
        setObjectUrl(created);
      })
      .catch((err) => {
        console.warn('Bundled link preview image could not be loaded', mxc, err);
      });

    return () => {
      alive = false;
      if (created) {
        URL.revokeObjectURL(created);
      }
    };
    // The mxc names the ciphertext, so the same mxc is the same image; the
    // object itself is rebuilt from event content on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mx, mxc, type, useAuthentication]);

  return objectUrl;
};
