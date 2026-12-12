import { ReactNode, SyntheticEvent, useEffect, useRef, useState } from 'react';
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
  IThumbnailContent,
  IVideoInfo,
  MATRIX_BLUR_HASH_PROPERTY_NAME,
} from '../../../../types/matrix/common';
import * as css from './style.css';
import { AsyncStatus } from '../../../hooks/useAsyncCallback';
import { useMediaSrc } from '../../../hooks/useMediaSrc';
import { useHoverPlay } from '../../../hooks/useHoverPlay';
import { validBlurHash } from '../../../utils/blurHash';
import { Video } from '../../media';
import { isMediaRevealed, revealMedia } from '../../../utils/mediaConsent';
import { AttachmentLoadError } from './AttachmentLoadError';
import { useMediaDownload } from '../../../hooks/useMediaDownload';

type VideoContentProps = {
  body: string;
  /** Sender's filename, so a save from the element's own menu keeps it. */
  filename?: string;
  mimeType: string;
  url: string;
  info: IVideoInfo & IThumbnailContent;
  encInfo?: EncryptedAttachmentInfo;
  /**
   * Sent from the GIF picker, or otherwise marked as a GIF by the sender.
   *
   * A GIF is a moving image, not a video someone chose to watch: it loops, it
   * is silent, and a transport bar under it is furniture. Everything else gets
   * ordinary player controls and stays paused until asked.
   */
  gif?: boolean;
  markedAsSpoiler?: boolean;
  spoilerReason?: string;
  renderThumbnail?: () => ReactNode;
  /**
   * False when MSC4278 or "Disable Media Auto Load" says media in this room
   * waits for a click. Then not even the metadata is requested (and for
   * encrypted media, not the whole file) until the user presses Load.
   * Default true.
   */
  autoLoad?: boolean;
  /**
   * Chrome drawn over the top-right of the player. The media feed's entry
   * point lives here: a video in the timeline plays in place, and this is what
   * takes it full-screen alongside the rest of the room's media.
   */
  renderOverlay?: () => ReactNode;
};

/**
 * A video attachment, played by the browser's own video element.
 *
 * This used to drive a hand-built player: a "Watch" button that had to be
 * pressed before anything loaded, a manual fetch of the whole file into a blob,
 * duration and size badges painted over the corner, and autoplay-with-loop once
 * it finally started — which is GIF behaviour, applied to every video including
 * hour-long ones. Meanwhile the audio side had already been reduced to a native
 * element over `useMediaSrc`, and video simply never followed.
 *
 * It follows now, and inherits what that hook already gets right: plain media
 * streams from a URL instead of being downloaded in full before it can start,
 * and only encrypted or authenticated media takes the blob path. `preload` is
 * "metadata", so a timeline full of videos costs a few headers rather than the
 * files themselves — which is what the Watch gate was really for.
 */
export const VideoContent = as<'div', VideoContentProps>(
  (
    {
      className,
      body,
      filename,
      mimeType,
      url,
      info,
      encInfo,
      gif,
      markedAsSpoiler,
      spoilerReason,
      renderThumbnail,
      renderOverlay,
      autoLoad,
      ...props
    },
    ref,
  ) => {
    const [consented, setConsented] = useState(() => isMediaRevealed(url));
    const loadAllowed = autoLoad !== false || consented;
    const { src, state, retry, needsBlob, onSrcError, controlsList } = useMediaSrc(
      url,
      mimeType,
      encInfo,
      filename,
      loadAllowed,
    );
    const blurHash = validBlurHash(info.thumbnail_info?.[MATRIX_BLUR_HASH_PROPERTY_NAME]);
    // In low animation mode a GIF holds still until pointed at or focused.
    // `hoverProps` is empty when the mode is off, so this costs nothing then.
    const { lowAnimationMode, hovered, hoverProps } = useHoverPlay();
    const videoRef = useRef<HTMLVideoElement>(null);

    const [blurred, setBlurred] = useState(markedAsSpoiler ?? false);
    // Set when the browser refuses to autoplay. Linux and Android both do, and
    // a looping GIF has no play button of its own, so without this it sits
    // there as a dead still frame with no way to start it.
    const [playbackRefused, setPlaybackRefused] = useState(false);
    // A video's MIME type names only the container (video/mp4), not the codecs, so whether this
    // browser can play it shows only once it tries: a picture it can't decode (H.265 without a
    // decoder for it, as on Linux) loads as sound over a blank frame, with no size, or a local
    // blob fails as an unsupported source. The file is offered instead.
    const [unplayable, setUnplayable] = useState(false);
    const { download, downloading } = useMediaDownload(filename ?? body, url, mimeType, encInfo);

    const handleLoadedMetadata = (event: SyntheticEvent<HTMLVideoElement>) => {
      if (event.currentTarget.videoWidth === 0) {
        setUnplayable(true);
      }
    };
    const handleError = (event: SyntheticEvent<HTMLVideoElement>) => {
      const mediaError = event.currentTarget.error;
      // Only a blob is known to have arrived: on a URL, a failed request reports the same code.
      if (needsBlob && mediaError?.code === mediaError?.MEDIA_ERR_SRC_NOT_SUPPORTED) {
        setUnplayable(true);
        return;
      }
      onSrcError();
    };

    const autoPlay = !!gif && !lowAnimationMode;

    useEffect(() => {
      const video = videoRef.current;
      if (!gif || !lowAnimationMode || !video) return;
      if (hovered) {
        video.play().catch(() => setPlaybackRefused(true));
      } else {
        video.pause();
        video.currentTime = 0;
      }
    }, [gif, lowAnimationMode, hovered]);

    useEffect(() => {
      const video = videoRef.current;
      if (!autoPlay || !video || !src) return;
      video.play().catch(() => setPlaybackRefused(true));
    }, [autoPlay, src]);

    if (needsBlob && state.status === AsyncStatus.Error) {
      return (
        <Box
          className={classNames(css.RelativeBase, className)}
          alignItems="Center"
          justifyContent="Center"
          {...props}
          ref={ref}
        >
          <AttachmentLoadError error={state.error} onRetry={retry} size="300" />
        </Box>
      );
    }

    return (
      <Box className={classNames(css.RelativeBase, className)} {...hoverProps} {...props} ref={ref}>
        {typeof blurHash === 'string' && (
          <BlurhashCanvas
            style={{ width: '100%', height: '100%' }}
            width={32}
            height={32}
            hash={blurHash}
            punch={1}
          />
        )}
        {renderThumbnail && (
          <Box
            className={classNames(css.AbsoluteContainer, blurred && css.Blur)}
            alignItems="Center"
            justifyContent="Center"
          >
            {renderThumbnail()}
          </Box>
        )}
        {!loadAllowed ? (
          <Box className={css.AbsoluteContainer} alignItems="Center" justifyContent="Center">
            <Button
              variant="Secondary"
              fill="Solid"
              radii="300"
              size="300"
              onClick={() => {
                revealMedia(url);
                setConsented(true);
              }}
              before={<Icon size="Inherit" src={Icons.Play} filled />}
            >
              <Text size="B300">Load video</Text>
            </Button>
          </Box>
        ) : needsBlob && state.status !== AsyncStatus.Success ? (
          <Box className={css.AbsoluteContainer} alignItems="Center" justifyContent="Center">
            <Spinner variant="Secondary" />
          </Box>
        ) : unplayable ? (
          <Box
            className={css.AbsoluteContainer}
            direction="Column"
            alignItems="Center"
            justifyContent="Center"
            gap="200"
            role="alert"
          >
            <Badge variant="Secondary" fill="Solid">
              <Text size="L400">Can&apos;t play this format here</Text>
            </Badge>
            <Button
              variant="Secondary"
              fill="Solid"
              radii="300"
              size="300"
              onClick={download}
              disabled={downloading}
              before={<Icon size="Inherit" src={Icons.Download} />}
            >
              <Text size="B300">Download</Text>
            </Button>
          </Box>
        ) : (
          <Box className={classNames(css.AbsoluteContainer, blurred && css.Blur)}>
            <Video
              ref={videoRef}
              title={body}
              src={src}
              // A GIF shows controls only once the browser has refused to play
              // it, which is the one case where the user has no other way in.
              controls={!gif || playbackRefused}
              controlsList={controlsList}
              autoPlay={autoPlay}
              loop={!!gif}
              muted={!!gif}
              playsInline
              preload="metadata"
              onLoadedMetadata={handleLoadedMetadata}
              onError={handleError}
            />
          </Box>
        )}
        {renderOverlay && !blurred && <Box className={css.AbsoluteHeader}>{renderOverlay()}</Box>}
        {blurred && (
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
                  onClick={() => setBlurred(false)}
                >
                  <Text size="B300">Spoiler</Text>
                </Chip>
              )}
            </TooltipProvider>
          </Box>
        )}
      </Box>
    );
  },
);
