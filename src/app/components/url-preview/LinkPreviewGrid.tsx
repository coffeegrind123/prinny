import { useCallback, useEffect, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import classNames from 'classnames';
import { Box, Icon, Icons, Spinner, Text } from 'folds';
import { ScreenSize, useScreenSizeContext } from '../../hooks/useScreenSize';
import { dismissedUrlPreviewKey, dismissedUrlPreviewsAtom } from '../../state/dismissedUrlPreviews';
import { openLinkPreviewsAtom } from '../../state/openLinkPreview';
import { SentPreviewLink, tileColumns, visibleTiles } from '../../utils/linkPreviews';
import { GatedUrlPreviewCard } from './GatedUrlPreviewCard';
import { UrlPreviewHolder } from './UrlPreviewCard';
import { LinkTileKind, LinkTileStatus, useLinkTile } from './useLinkTile';
import * as css from './LinkPreviewGrid.css';

const linkKey = (link: SentPreviewLink): string => dismissedUrlPreviewKey(link.url, link.eventId);

type LinkTileButtonProps = {
  link: SentPreviewLink;
  mediaPreviews: boolean;
  open: boolean;
  onToggle: (key: string) => void;
  onStatus: (key: string, status: LinkTileStatus) => void;
};

function LinkTileButton({ link, mediaPreviews, open, onToggle, onStatus }: LinkTileButtonProps) {
  const tile = useLinkTile(link, mediaPreviews);
  const key = linkKey(link);
  useEffect(() => onStatus(key, tile.status), [key, tile.status, onStatus]);

  const [failedImages, setFailedImages] = useState<string[]>([]);
  const image = [tile.image, tile.imageFallback].find((src) => src && !failedImages.includes(src));
  const plays = tile.kind === LinkTileKind.Video || tile.kind === LinkTileKind.Audio;

  return (
    <button
      type="button"
      className={css.Tile}
      aria-expanded={open}
      aria-label={tile.title ? `${tile.title}, ${tile.site}` : link.url}
      title={link.url}
      data-link-tile=""
      onClick={() => onToggle(key)}
    >
      {image && (
        <img
          className={css.TileImage}
          src={image}
          alt=""
          draggable={false}
          // pbs.twimg.com answers 403 to a cross-origin referrer.
          referrerPolicy="no-referrer"
          onError={() => setFailedImages((failed) => [...failed, image])}
        />
      )}
      {tile.status === LinkTileStatus.Loading && (
        <span className={css.TileCenter}>
          <Spinner variant="Secondary" size="200" />
        </span>
      )}
      {plays && (
        <span className={css.TileCenter}>
          <span className={css.TilePlay}>
            <Icon size="200" src={Icons.Play} filled />
          </span>
        </span>
      )}
      {tile.kind === LinkTileKind.Gif && (
        <Text as="span" size="L400" className={css.TileBadge}>
          GIF
        </Text>
      )}
      <span className={classNames(css.TileLabel, image && css.TileLabelOnImage)}>
        <Text as="span" size="T200" truncate>
          {tile.site}
        </Text>
        <Text as="span" size="T300" className={css.TileTitle}>
          <b>{tile.title ?? link.url}</b>
        </Text>
      </span>
    </button>
  );
}

type LinkPreviewGridProps = {
  links: SentPreviewLink[];
  roomId?: string;
  /** False keeps pictures and third-party requests behind a click, as in `GatedUrlPreviewCard`. */
  mediaPreviews: boolean;
};

/**
 * Several link previews as a grid of tiles. A click opens the link's full card
 * under the grid, with its player, poll or gallery.
 */
export function LinkPreviewGrid({ links, roomId, mediaPreviews }: LinkPreviewGridProps) {
  const narrow = useScreenSizeContext() === ScreenSize.Mobile;
  const dismissed = useAtomValue(dismissedUrlPreviewsAtom);
  const [openKeys, setOpenKeys] = useAtom(openLinkPreviewsAtom);
  const [showAll, setShowAll] = useState(false);
  const [statuses, setStatuses] = useState<Record<string, LinkTileStatus>>({});

  const handleStatus = useCallback((key: string, status: LinkTileStatus) => {
    setStatuses((current) => (current[key] === status ? current : { ...current, [key]: status }));
  }, []);

  const shownLinks = links.filter((link) => !dismissed.has(linkKey(link)));

  const renderCard = (link: SentPreviewLink) => (
    <UrlPreviewHolder>
      <GatedUrlPreviewCard
        key={linkKey(link)}
        url={link.url}
        ts={link.ts}
        roomId={roomId}
        eventId={link.eventId}
        mediaPreviews={mediaPreviews}
        bundled={link.bundled}
        homeserverPreview={link.homeserverPreview}
      />
    </UrlPreviewHolder>
  );

  if (shownLinks.length === 0) return null;
  if (shownLinks.length === 1) return renderCard(shownLinks[0]);
  // A homeserver with previews off knows nothing about any of them. The cards
  // draw nothing then, and tiles repeating the links would be noise.
  if (shownLinks.every((link) => statuses[linkKey(link)] === LinkTileStatus.Empty)) return null;

  const { shown, hidden } = showAll
    ? { shown: shownLinks.length, hidden: 0 }
    : visibleTiles(shownLinks.length);
  const tiles = shownLinks.slice(0, shown);
  const openLink = shownLinks.find((link) => openKeys.has(linkKey(link)));

  const handleToggle = (key: string) => {
    const next = new Set(openKeys);
    // One card at a time per grid.
    shownLinks.forEach((link) => next.delete(linkKey(link)));
    if (!openKeys.has(key)) next.add(key);
    setOpenKeys(next);
  };

  return (
    <Box direction="Column">
      <div
        className={css.Grid}
        style={{
          gridTemplateColumns: `repeat(${tileColumns(tiles.length + (hidden ? 1 : 0), narrow)}, 1fr)`,
        }}
        data-link-grid=""
      >
        {tiles.map((link) => (
          <LinkTileButton
            key={linkKey(link)}
            link={link}
            mediaPreviews={mediaPreviews}
            open={link === openLink}
            onToggle={handleToggle}
            onStatus={handleStatus}
          />
        ))}
        {hidden > 0 && (
          <button
            type="button"
            className={css.Tile}
            aria-label={`Show ${hidden} more links`}
            onClick={() => setShowAll(true)}
          >
            <span className={css.TileCenter}>
              <Text as="span" size="H3">
                +{hidden}
              </Text>
            </span>
          </button>
        )}
      </div>
      {openLink && renderCard(openLink)}
    </Box>
  );
}
