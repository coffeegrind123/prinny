import { ReactNode, SyntheticEvent, useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Chip,
  Icon,
  Icons,
  Spinner,
  Text,
  Tooltip,
  TooltipProvider,
  as,
} from 'folds';
import classNames from 'classnames';
import { BlurhashCanvas } from '../../BlurhashCanvas';
import { EncryptedAttachmentInfo } from 'browser-encrypt-attachment';
import {
  IImageInfo,
  MATRIX_ANIMATED_PROPERTY_NAME,
  MATRIX_ANIMATED_UNSTABLE_PROPERTY_NAME,
  MATRIX_BLUR_HASH_PROPERTY_NAME,
} from '../../../../types/matrix/common';
import { AsyncStatus, useAsyncLoad } from '../../../hooks/useAsyncCallback';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { PhotoViewer } from '../../photo-viewer';
import * as css from './style.css';
import { bytesToSize } from '../../../utils/common';
import { FALLBACK_MIMETYPE } from '../../../utils/mimeTypes';
import { decryptFile, downloadEncryptedMedia, mxcUrlToHttp } from '../../../utils/matrix';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { useCachedMedia } from '../../../hooks/useCachedMedia';
import { attachmentCacheKey } from '../../../utils/mediaCache';
import { validBlurHash } from '../../../utils/blurHash';
import { isMediaRevealed, revealMedia } from '../../../utils/mediaConsent';
import { AttachmentLoadError } from './AttachmentLoadError';
import { useHoverPlay } from '../../../hooks/useHoverPlay';
import { StillImage } from '../../media';
import { clearFailure, isBackedOff, recordFailure } from '../../../utils/requestBackoff';

type RenderImageProps = {
  alt: string;
  title: string;
  src: string;
  onLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError: () => void;
  onClick: () => void;
  tabIndex: number;
};
export type ImageContentProps = {
  body: string;
  mimeType?: string;
  url: string;
  info?: IImageInfo;
  encInfo?: EncryptedAttachmentInfo;
  autoPlay?: boolean;
  markedAsSpoiler?: boolean;
  spoilerReason?: string;
  renderImage: (props: RenderImageProps) => ReactNode;
};
export const ImageContent = as<'div', ImageContentProps>(
  (
    {
      className,
      body,
      mimeType,
      url,
      info,
      encInfo,
      autoPlay,
      markedAsSpoiler,
      spoilerReason,
      renderImage,
      ...props
    },
    ref,
  ) => {
    const mx = useMatrixClient();
    const useAuthentication = useMediaAuthentication();
    const blurHash = validBlurHash(info?.[MATRIX_BLUR_HASH_PROPERTY_NAME]);

    const [load, setLoad] = useState(false);
    const [error, setError] = useState(false);
    const [viewer, setViewer] = useState(false);
    const [blurred, setBlurred] = useState(markedAsSpoiler ?? false);

    const [urlState, loadSrc] = useAsyncLoad<string, Error, []>(
      useCallback(async () => {
        const mediaUrl = mxcUrlToHttp(mx, url, useAuthentication);
        if (!mediaUrl) throw new Error('Invalid media URL');
        // A URL that just failed is not asked again until its wait is over (a remount would ask
        // again at once otherwise); Retry clears it.
        if (isBackedOff(mediaUrl)) {
          throw new Error('This image failed to load a moment ago');
        }
        return mediaUrl;
      }, [mx, url, useAuthentication]),
    );

    // A plain URL is used as it is; decrypted media is shown through an object URL shared with
    // everything else that shows the file, such as the media feed. See `mediaCache`.
    const mediaUrl = urlState.status === AsyncStatus.Success ? urlState.data : undefined;
    const safeMimeType = mimeType ?? FALLBACK_MIMETYPE;
    const [decryptedState] = useCachedMedia(
      mediaUrl && encInfo ? attachmentCacheKey(mediaUrl, safeMimeType, encInfo) : undefined,
      async (signal) => {
        if (!mediaUrl || !encInfo) throw new Error('Invalid media URL');
        try {
          const fileContent = await downloadEncryptedMedia(
            mediaUrl,
            (encBuf) => decryptFile(encBuf, safeMimeType, encInfo),
            signal,
          );
          clearFailure(mediaUrl);
          return fileContent;
        } catch (err) {
          // Scrolled away before it finished: that is not a failure to wait out.
          if (!signal.aborted) recordFailure(mediaUrl);
          throw err;
        }
      },
    );
    const srcState = mediaUrl && encInfo ? decryptedState : urlState;
    const src = srcState.status === AsyncStatus.Success ? srcState.data : undefined;

    // `is_animated` is the sender's claim; it decides only the badge and the pause, so it is not
    // verified. In low animation mode an animated image holds still until pointed at or focused:
    // a canvas copy of its current frame covers it.
    const animated =
      info?.[MATRIX_ANIMATED_PROPERTY_NAME] === true ||
      info?.[MATRIX_ANIMATED_UNSTABLE_PROPERTY_NAME] === true;
    const { lowAnimationMode, hovered, hoverProps } = useHoverPlay();
    const [loadedImage, setLoadedImage] = useState<HTMLImageElement>();
    const stillSource = animated && lowAnimationMode && !hovered ? loadedImage : undefined;
    const paused = stillSource !== undefined;
    const animatedBadge = animated && (!load || paused);
    const sizeBadge = !load && typeof info?.size === 'number';

    // The URL the <img> loads directly; encrypted media arrives as a blob, whose failures are
    // recorded where it is downloaded.
    const directSrc = encInfo ? undefined : src;

    const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
      if (directSrc) {
        clearFailure(directSrc);
      }
      setLoad(true);
      setLoadedImage(event.currentTarget);
    };
    const handleError = () => {
      if (directSrc) {
        recordFailure(directSrc);
      }
      setLoad(false);
      setError(true);
    };

    const handleRetry = () => {
      const failedUrl = mxcUrlToHttp(mx, url, useAuthentication);
      if (failedUrl) {
        clearFailure(failedUrl);
      }
      setError(false);
      loadSrc();
    };

    useEffect(() => {
      if (autoPlay || isMediaRevealed(url)) loadSrc();
    }, [autoPlay, url, loadSrc]);

    // Auto-load can be withdrawn after an image already loaded: the setting
    // changed, or it was not known yet when this mounted. The image then goes
    // back behind View unless the user asked for it.
    const [consented, setConsented] = useState(false);
    const suppressed = !autoPlay && !consented && !isMediaRevealed(url);

    const handleView = () => {
      revealMedia(url);
      setConsented(true);
      if (srcState.status === AsyncStatus.Idle) loadSrc();
    };

    return (
      <Box
        className={classNames(css.RelativeBase, className)}
        data-image-loaded={load}
        {...hoverProps}
        {...props}
        ref={ref}
      >
        {viewer && src && !suppressed && (
          <PhotoViewer src={src} alt={body} requestClose={() => setViewer(false)} />
        )}
        {typeof blurHash === 'string' && !load && (
          <BlurhashCanvas
            style={{ width: '100%', height: '100%' }}
            width={32}
            height={32}
            hash={blurHash}
            punch={1}
          />
        )}
        {!markedAsSpoiler &&
          ((!autoPlay && srcState.status === AsyncStatus.Idle) ||
            (suppressed && srcState.status === AsyncStatus.Success)) && (
            <Box className={css.AbsoluteContainer} alignItems="Center" justifyContent="Center">
              <Button
                variant="Secondary"
                fill="Solid"
                radii="300"
                size="300"
                onClick={handleView}
                before={<Icon size="Inherit" src={Icons.Photo} filled />}
              >
                <Text size="B300">View</Text>
              </Button>
            </Box>
          )}
        {stillSource && !suppressed && (
          <Box
            className={classNames(css.AbsoluteContainer, blurred && css.Blur)}
            style={{ pointerEvents: 'none' }}
          >
            <StillImage source={stillSource} />
          </Box>
        )}
        {src && !suppressed && (
          // Hidden by opacity while paused, so it stays clickable and focusable.
          <Box
            className={classNames(css.AbsoluteContainer, blurred && css.Blur)}
            style={paused ? { opacity: 0 } : undefined}
          >
            {renderImage({
              alt: body,
              title: body,
              src,
              onLoad: handleLoad,
              onError: handleError,
              onClick: () => setViewer(true),
              tabIndex: 0,
            })}
          </Box>
        )}
        {blurred && !error && srcState.status !== AsyncStatus.Error && (
          <Box className={css.AbsoluteContainer} alignItems="Center" justifyContent="Center">
            <TooltipProvider
              tooltip={
                typeof spoilerReason === 'string' && (
                  <Tooltip variant="Secondary">
                    <Text>{spoilerReason}</Text>
                  </Tooltip>
                )
              }
              position="Top"
              align="Center"
            >
              {(triggerRef) => (
                <Chip
                  ref={triggerRef}
                  variant="Secondary"
                  radii="Pill"
                  size="500"
                  outlined
                  onClick={() => {
                    setBlurred(false);
                    revealMedia(url);
                    setConsented(true);
                    if (srcState.status === AsyncStatus.Idle) {
                      loadSrc();
                    }
                  }}
                >
                  <Text size="B300">Spoiler</Text>
                </Chip>
              )}
            </TooltipProvider>
          </Box>
        )}
        {(srcState.status === AsyncStatus.Loading || srcState.status === AsyncStatus.Success) &&
          !load &&
          !blurred &&
          !suppressed && (
            <Box className={css.AbsoluteContainer} alignItems="Center" justifyContent="Center">
              <Spinner variant="Secondary" />
            </Box>
          )}
        {(error || srcState.status === AsyncStatus.Error) && (
          <Box className={css.AbsoluteContainer} alignItems="Center" justifyContent="Center">
            <AttachmentLoadError
              error={srcState.status === AsyncStatus.Error ? srcState.error : undefined}
              onRetry={handleRetry}
              size="300"
            />
          </Box>
        )}
        {(animatedBadge || sizeBadge) && (
          <Box className={css.AbsoluteFooter} justifyContent="End" alignContent="Center" gap="200">
            {animatedBadge && (
              <Badge variant="Secondary" fill="Soft">
                <Text size="L400">GIF</Text>
              </Badge>
            )}
            {sizeBadge && (
              <Badge variant="Secondary" fill="Soft">
                <Text size="L400">{bytesToSize(info?.size ?? 0)}</Text>
              </Badge>
            )}
          </Box>
        )}
      </Box>
    );
  },
);
