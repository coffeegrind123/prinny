import { MouseEvent, MouseEventHandler, useState } from 'react';
import FileSaver from '../../utils/save-file';
import {
  Box,
  Icon,
  IconButton,
  Icons,
  IconSrc,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Spinner,
  Text,
} from 'folds';
import { FocusTrap } from '../focus-trap';
import { clipboardCanHoldImages, copyImageBlob } from '../../utils/copyImage';
import { errorMessage } from '../../utils/errorMessage';
import { stopPropagation } from '../../utils/keyboard';
import { downloadMedia } from '../../utils/matrix';
import { webUrlOrUndefined } from '../../utils/safeUrl';
import { StageMenu, useStageMenu } from './StageMenu';
import { useStageZoom } from './useStageZoom';
import * as css from './viewer.css';

type RailButtonProps = {
  icon: IconSrc;
  text: string;
  label: string;
  busy?: boolean;
  pressed?: boolean;
  onClick: () => void;
};
function RailButton({ icon, text, label, busy, pressed, onClick }: RailButtonProps) {
  return (
    <button
      type="button"
      className={css.FeedRailButton}
      onClick={onClick}
      disabled={busy}
      aria-label={label}
      aria-pressed={pressed}
    >
      {busy ? <Spinner variant="Secondary" size="300" /> : <Icon size="400" src={icon} />}
      <Text as="span" size="L400">
        {text}
      </Text>
    </button>
  );
}

export type PhotoViewerProps = {
  src: string;
  alt: string;
  requestClose: () => void;
  /** The page the picture is from, opened instead of the picture itself. Chosen by the sender. */
  externalUrl?: string;
};

/**
 * One picture on the media feed's stage, for pictures with no feed around them: an avatar, a
 * link's picture, a search result, a pin, a notification.
 */
export function PhotoViewer({ src, alt, requestClose, externalUrl }: PhotoViewerProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<'save' | 'copy'>();
  const [notice, setNotice] = useState<string>();
  const zoom = useStageZoom(loaded);
  const menu = useStageMenu();

  // Fetched as the rest of the app does: the picture's address may need the access token, which a
  // download started by the browser itself does not carry.
  const withImage = async (job: 'save' | 'copy', handle: (blob: Blob) => void | Promise<void>) => {
    setBusy(job);
    setNotice(undefined);
    try {
      await handle(await downloadMedia(src));
      if (job === 'copy') setNotice('Copied.');
    } catch (err) {
      setNotice(
        errorMessage(
          err,
          job === 'save' ? 'Could not save this image.' : 'Could not copy this image.',
        ),
      );
    } finally {
      setBusy(undefined);
    }
  };

  const saveImage = () => withImage('save', (blob) => FileSaver.saveAs(blob, alt || 'image'));

  const handleStageClick: MouseEventHandler<HTMLButtonElement> = (evt) => {
    if (menu.takeDismissClick()) return;
    // From the keyboard there is no point to have hit. A drag that ends beside the picture is a
    // pan that overshot.
    const beside = evt.detail === 0 || !zoom.hitMedia(evt.clientX, evt.clientY);
    if (beside && !zoom.zoomedIn) requestClose();
  };

  return (
    <Overlay
      open
      backdrop={<OverlayBackdrop />}
      onContextMenu={(evt: MouseEvent) => evt.stopPropagation()}
    >
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: requestClose,
            clickOutsideDeactivates: () => !menu.openRef.current,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Box
            className={css.Feed}
            role="dialog"
            aria-modal
            aria-label={alt ? `Image: ${alt}` : 'Image'}
            tabIndex={-1}
          >
            <Box className={css.FeedTopBar} alignItems="Center" gap="200">
              <Box className={css.FeedBarGroup} alignItems="Center" gap="100">
                <IconButton
                  size="300"
                  radii="300"
                  variant="Background"
                  onClick={requestClose}
                  aria-label="Back"
                >
                  <Icon size="50" src={Icons.ArrowLeft} />
                </IconButton>
              </Box>
            </Box>
            <div className={css.FeedPage}>
              <img className={css.FeedBackdrop} src={src} alt="" aria-hidden />
              <img
                className={css.FeedMedia}
                ref={(node) => {
                  zoom.mediaRef.current = node;
                }}
                src={src}
                alt={alt}
                style={zoom.imageStyle}
                draggable={false}
                onLoad={(evt) => {
                  setLoaded(true);
                  zoom.handleImageLoad(evt);
                }}
                onError={() => setFailed(true)}
              />
              {!loaded && (
                <Box className={css.FeedCenterBadge}>
                  {failed ? (
                    <Box className={css.FeedBarGroup} role="alert">
                      <Icon size="100" src={Icons.Warning} />
                      <Text size="T300">Failed to load this image.</Text>
                    </Box>
                  ) : (
                    <Spinner variant="Secondary" size="400" />
                  )}
                </Box>
              )}
              <button
                type="button"
                className={css.FeedTapTarget}
                onClick={handleStageClick}
                aria-label="Close"
                {...zoom.stageHandlers}
                {...menu.handlers}
              />
              <StageMenu
                menu={menu}
                saveLabel="Save Image"
                saveDisabled={busy === 'save'}
                onSave={saveImage}
                onCopyImage={async () => copyImageBlob(await downloadMedia(src))}
              />
              <Box className={css.FeedScrimTop} />
              <Box className={css.FeedScrimBottom} />
              <Box className={css.FeedInfo} direction="Column" gap="100">
                <Text size="H5" truncate>
                  {alt}
                </Text>
                <Text size="T200" role="status">
                  {notice}
                </Text>
              </Box>
              <Box className={css.FeedRail}>
                <RailButton
                  icon={Icons.Download}
                  text="Save"
                  label="Save image"
                  busy={busy === 'save'}
                  onClick={saveImage}
                />
                {clipboardCanHoldImages() && (
                  <RailButton
                    icon={Icons.File}
                    text="Copy"
                    label="Copy image"
                    busy={busy === 'copy'}
                    onClick={() => withImage('copy', copyImageBlob)}
                  />
                )}
                <RailButton
                  icon={Icons.External}
                  text="Open"
                  label="Open in browser"
                  onClick={() =>
                    window.open(
                      webUrlOrUndefined(externalUrl) ?? src,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                />
                {loaded && (
                  <RailButton
                    icon={zoom.zoomedIn ? Icons.Minus : Icons.Plus}
                    text={zoom.zoomedIn ? zoom.percent : 'Zoom'}
                    label={zoom.zoomLabel}
                    pressed={zoom.zoomedIn}
                    onClick={zoom.toggleZoom}
                  />
                )}
              </Box>
            </div>
          </Box>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
