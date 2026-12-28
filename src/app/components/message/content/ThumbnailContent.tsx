import { ReactNode } from 'react';
import { IThumbnailContent } from '../../../../types/matrix/common';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { AsyncStatus } from '../../../hooks/useAsyncCallback';
import {
  decryptFile,
  downloadEncryptedMedia,
  isFinalAttachmentError,
  mxcUrlToHttp,
} from '../../../utils/matrix';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { useCachedMedia } from '../../../hooks/useCachedMedia';
import { attachmentCacheKey } from '../../../utils/mediaCache';
import { getImageSafeMimeType } from '../../../utils/mimeTypes';
import { AttachmentLoadError } from './AttachmentLoadError';

export type ThumbnailContentProps = {
  info: IThumbnailContent;
  renderImage: (src: string) => ReactNode;
};
export function ThumbnailContent({ info, renderImage }: ThumbnailContentProps) {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();

  const thumbMimeType = info.thumbnail_info?.mimetype;
  const thumbMxcUrl = info.thumbnail_file?.url ?? info.thumbnail_url;
  const encInfo = info.thumbnail_file;
  const mediaUrl =
    typeof thumbMxcUrl === 'string' && typeof thumbMimeType === 'string'
      ? mxcUrlToHttp(mx, thumbMxcUrl, useAuthentication)
      : null;
  const safeMimeType = getImageSafeMimeType(thumbMimeType);

  const [decryptedState] = useCachedMedia(
    mediaUrl && encInfo ? attachmentCacheKey(mediaUrl, safeMimeType, encInfo) : undefined,
    async (signal) => {
      if (!mediaUrl || !encInfo) throw new Error('Failed to load thumbnail');
      return downloadEncryptedMedia(
        mediaUrl,
        (encBuf) => decryptFile(encBuf, safeMimeType, encInfo),
        signal,
      );
    },
  );
  const decryptedSrc =
    decryptedState.status === AsyncStatus.Success ? decryptedState.data : undefined;
  const src = encInfo ? decryptedSrc : mediaUrl;

  if (src) return renderImage(src);
  // A thumbnail is decoration: a missing one or a network failure stays silent, so it cannot cover
  // the media's own controls. A tampered or undecryptable one is said, because the reader must
  // know why nothing is shown.
  if (decryptedState.status === AsyncStatus.Error && isFinalAttachmentError(decryptedState.error)) {
    return <AttachmentLoadError error={decryptedState.error} />;
  }
  return null;
}
