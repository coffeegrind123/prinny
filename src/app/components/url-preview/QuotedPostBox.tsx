import { ReactNode, useState } from 'react';
import { Icon, Icons, Text, color } from 'folds';
import classNames from 'classnames';
import { QuotedPost, SocialEmbedMedia } from '../../utils/socialEmbed';
import { clipText, QUOTE_TEXT } from '../../utils/clipText';
import { ClippedText, ShowMoreButton } from './ExpandableText';
import * as css from './QuotedPostBox.css';

const mediaName = ({ type, gif }: SocialEmbedMedia): string => {
  if (gif) {
    return 'GIF';
  }
  return type === 'video' ? 'Video' : 'Photo';
};

/** What stands in for the text of a quoted post that has none. */
const mediaSummary = (media: SocialEmbedMedia[]): string => {
  const [name] = media.map(mediaName);
  if (media.length === 1) {
    return name;
  }
  const alike = media.every((item) => mediaName(item) === name);
  return `${media.length} ${alike ? `${name}s` : 'photos and videos'}`;
};

/** Two lines are too few to spend one on a blank, so a cut text runs on. */
const clipQuote = (text: string): string | undefined => {
  if (clipText(text, QUOTE_TEXT) === undefined) {
    return undefined;
  }
  const flat = text.replace(/\s+/g, ' ').trim();
  return clipText(flat, QUOTE_TEXT) ?? flat;
};

type MediaTileProps = {
  media: SocialEmbedMedia;
  /** How many more there are behind this one. */
  more?: number;
  className?: string;
  onOpen: (media: SocialEmbedMedia) => void;
};
function MediaTile({ media, more = 0, className, onOpen }: MediaTileProps) {
  const [failed, setFailed] = useState(false);
  const still = media.thumbnailUrl ?? (media.type === 'image' ? media.url : undefined);
  const mark = more > 0 ? `+${more}` : media.gif && 'GIF';

  return (
    <button
      type="button"
      className={classNames(css.Thumb, className)}
      aria-label={[`Open ${mediaName(media).toLowerCase()}`, media.alt].filter(Boolean).join(': ')}
      title={media.alt}
      onClick={(evt) => {
        evt.stopPropagation();
        onOpen(media);
      }}
    >
      {still && !failed && (
        <img
          className={css.Image}
          src={still}
          alt=""
          draggable={false}
          loading="lazy"
          // pbs.twimg.com answers 403 to a cross-origin referrer.
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
      {media.type === 'video' && !media.gif && (
        <span className={css.Play}>
          <Icon size="100" src={Icons.Play} filled />
        </span>
      )}
      {mark && (
        <Text as="span" size="L400" className={css.Mark}>
          {mark}
        </Text>
      )}
    </button>
  );
}

type QuotedPostBoxProps = {
  quote: QuotedPost;
  /** Opens it over the page. False when there is nothing to open it in. */
  onOpenMedia: (media: SocialEmbedMedia) => boolean;
  /** Draws it inside the card, for when `onOpenMedia` could not. */
  renderPlayer: (media: SocialEmbedMedia) => ReactNode;
};

/** A quoted post in a few lines, opened in place to its full text and all its media. */
export function QuotedPostBox({ quote, onOpenMedia, renderPlayer }: QuotedPostBoxProps) {
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState<SocialEmbedMedia>();

  if (quote.unavailable) {
    return (
      <div className={css.Box}>
        <Text size="T200" priority="300">
          The quoted post is unavailable.
        </Text>
      </div>
    );
  }

  const { authorName, authorHandle, url, text, media } = quote;
  const clipped = text ? clipQuote(text) : undefined;
  const expandable = clipped !== undefined || media.length > 1;
  const [first] = media;

  const handleOpen = (item: SocialEmbedMedia) => {
    if (!onOpenMedia(item)) {
      setPlaying(item);
    }
  };
  const handleToggle = () => {
    setExpanded(!expanded);
    setPlaying(undefined);
  };

  const authorJSX = (
    <>
      <b>{authorName ?? 'Quoted post'}</b>
      {authorHandle && authorHandle !== authorName && ` @${authorHandle}`}
    </>
  );

  return (
    <div className={css.Box} role="group" aria-label={`Quoted post by ${authorName ?? 'someone'}`}>
      <div className={css.Summary}>
        <div className={css.Words}>
          <div className={css.Author}>
            <Icon size="50" src={Icons.BlockQuote} />
            {url ? (
              <Text
                as="a"
                size="T200"
                truncate
                href={url}
                target="_blank"
                rel="noreferrer"
                style={{ color: color.SurfaceVariant.OnContainer, textDecoration: 'none' }}
              >
                {authorJSX}
              </Text>
            ) : (
              <Text size="T200" truncate>
                {authorJSX}
              </Text>
            )}
          </div>
          {text ? (
            <ClippedText short size="T200" text={text} clipped={expanded ? undefined : clipped} />
          ) : (
            media.length > 0 && (
              <Text size="T200" priority="300">
                {mediaSummary(media)}
              </Text>
            )
          )}
          {expandable && <ShowMoreButton expanded={expanded} onToggle={handleToggle} />}
        </div>
        {first && !expanded && !playing && (
          <MediaTile media={first} more={media.length - 1} onOpen={handleOpen} />
        )}
      </div>
      {expanded && media.length > 0 && (
        <div className={css.Grid}>
          {media.map((item) => (
            <MediaTile key={item.url} media={item} className={css.Tile} onOpen={handleOpen} />
          ))}
        </div>
      )}
      {playing && renderPlayer(playing)}
    </div>
  );
}
