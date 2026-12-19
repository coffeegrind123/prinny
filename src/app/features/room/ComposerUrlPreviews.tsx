import { Box, Icon, IconButton, Icons, Spinner, Text, color, config, toRem } from 'folds';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { ComposerPreviewStatus, ComposerUrlPreview } from '../../hooks/useComposerUrlPreviews';
import { previewImageMxc } from '../../utils/bundledUrlPreviews';
import { mxcUrlToHttp } from '../../utils/matrix';
import { tryDecodeURIComponent } from '../../utils/dom';

const THUMB_SIZE = 40;

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
};

const ogText = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;

function ComposerUrlPreviewRow({
  item,
  onRemove,
}: {
  item: ComposerUrlPreview;
  onRemove: (url: string) => void;
}) {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const mxc = previewImageMxc(item.preview);
  const thumb = mxc
    ? mxcUrlToHttp(mx, mxc, useAuthentication, THUMB_SIZE * 2, THUMB_SIZE * 2, 'crop', false)
    : null;
  const title = ogText(item.preview?.['og:title']);

  let detail: string;
  if (item.status === ComposerPreviewStatus.Loading) {
    detail = 'Loading preview…';
  } else if (item.status === ComposerPreviewStatus.Failed || !title) {
    detail = 'No preview; readers fetch their own';
  } else {
    detail = hostOf(item.url);
  }

  return (
    <Box alignItems="Center" gap="200" data-composer-preview={item.url}>
      <Box
        shrink="No"
        alignItems="Center"
        justifyContent="Center"
        style={{
          width: toRem(THUMB_SIZE),
          height: toRem(THUMB_SIZE),
          borderRadius: config.radii.R300,
          overflow: 'hidden',
          backgroundColor: color.SurfaceVariant.ContainerActive,
        }}
      >
        {item.status === ComposerPreviewStatus.Loading && (
          <Spinner size="200" variant="Secondary" />
        )}
        {item.status !== ComposerPreviewStatus.Loading && thumb && (
          <img src={thumb} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        )}
        {item.status !== ComposerPreviewStatus.Loading && !thumb && (
          <Icon size="100" src={Icons.Link} />
        )}
      </Box>
      <Box grow="Yes" direction="Column" style={{ minWidth: 0 }}>
        <Text size="T300" truncate>
          <b>{title ?? tryDecodeURIComponent(item.url)}</b>
        </Text>
        <Text size="T200" priority="300" truncate>
          {detail}
        </Text>
      </Box>
      <IconButton
        onClick={() => onRemove(item.url)}
        variant="SurfaceVariant"
        size="300"
        radii="300"
        aria-label="Don't attach this preview"
        title="Don't attach this preview"
      >
        <Icon src={Icons.Cross} size="50" />
      </IconButton>
    </Box>
  );
}

/**
 * The MSC4095 previews that will go inside the message, above the composer.
 * Removing one leaves it out of the bundle, and readers then show no card for
 * that link.
 */
export function ComposerUrlPreviews({
  previews,
  onRemove,
}: {
  previews: ComposerUrlPreview[];
  onRemove: (url: string) => void;
}) {
  if (previews.length === 0) {
    return null;
  }
  return (
    <Box
      direction="Column"
      gap="200"
      style={{ padding: `${config.space.S200} ${config.space.S300} 0` }}
      aria-label="Link previews to send"
    >
      {previews.map((item) => (
        <ComposerUrlPreviewRow key={item.url} item={item} onRemove={onRemove} />
      ))}
    </Box>
  );
}
