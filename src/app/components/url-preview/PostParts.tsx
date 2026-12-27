import { ReactNode, useState } from 'react';
import { Text } from 'folds';
import { Heart, LucideIcon, MessageCircle, Repeat2 } from 'lucide-react';
import { millify } from '../../plugins/millify';
import { isWebUrl } from '../../utils/safeUrl';
import { UrlPreviewContent } from './UrlPreview';
import * as css from './PostParts.css';

type PostContentProps = {
  /** The author's picture, for a post that is only text. */
  avatar?: unknown;
  children: ReactNode;
};

/** A post's text and what goes with it, beside its author's picture when given one. */
export function PostContent({ avatar, children }: PostContentProps) {
  const [failed, setFailed] = useState(false);

  if (!isWebUrl(avatar) || failed) {
    return <UrlPreviewContent>{children}</UrlPreviewContent>;
  }
  return (
    <div className={css.TextPost}>
      <img
        className={css.TextPostAvatar}
        src={avatar}
        alt=""
        draggable={false}
        // pbs.twimg.com answers 403 to a cross-origin referrer.
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      <UrlPreviewContent style={{ minWidth: 0 }}>{children}</UrlPreviewContent>
    </div>
  );
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

type StatProps = { icon: LucideIcon; name: string; value: number };
function Stat({ icon: StatIcon, name, value }: StatProps) {
  const label = `${value.toLocaleString()} ${name}`;
  return (
    <span className={css.Stat} title={label} role="img" aria-label={label}>
      <StatIcon size={16} aria-hidden />
      {/* A zero is left out, as X and Bluesky do. */}
      {value > 0 && (
        <Text as="span" size="T200">
          {millify(value)}
        </Text>
      )}
    </span>
  );
}

type PostStatsProps = Record<'replies' | 'reposts' | 'likes', unknown>;

/** The counts under a post, in the order X and Bluesky have them. */
export function PostStats({ replies, reposts, likes }: PostStatsProps) {
  return (
    <div className={css.Stats}>
      <Stat icon={MessageCircle} name="replies" value={count(replies)} />
      <Stat icon={Repeat2} name="reposts" value={count(reposts)} />
      <Stat icon={Heart} name="likes" value={count(likes)} />
    </div>
  );
}
