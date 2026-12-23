import { AvatarFallback, AvatarImage, color } from 'folds';
import { ReactEventHandler, ReactNode } from 'react';
import classNames from 'classnames';
import * as css from './UserAvatar.css';
import colorMXID from '../../../util/colorMXID';
import { useDesign } from '../../design/useDesign';
import { Design } from '../../design/scope';
import { nameInitials } from '../../utils/common';
import { useImageFailure } from '../../hooks/useImageFailure';

type UserAvatarProps = {
  className?: string;
  userId: string;
  src?: string;
  alt?: string;
  renderFallback: () => ReactNode;
};
/** The name's first letter; a user ID's without its sigil. */
const initialOf = (name: string): string => nameInitials(name.replace(/^@/, '')).toUpperCase();

export function UserAvatar({ className, userId, src, alt, renderFallback }: UserAvatarProps) {
  const { failed, onError, onLoad } = useImageFailure(src);
  // Classic draws a person as an icon in some places and by initial in others.
  const drawInitial = useDesign() === Design.Prinny && !!alt;

  const handleLoad: ReactEventHandler<HTMLImageElement> = (evt) => {
    onLoad();
    evt.currentTarget.setAttribute('data-image-loaded', 'true');
  };

  if (!src || failed) {
    return (
      <AvatarFallback
        style={{ backgroundColor: colorMXID(userId), color: color.Surface.Container }}
        className={classNames(css.UserAvatar, className)}
      >
        {drawInitial ? <span>{initialOf(alt)}</span> : renderFallback()}
      </AvatarFallback>
    );
  }

  return (
    <AvatarImage
      className={classNames(css.UserAvatar, className)}
      src={src}
      alt={alt}
      onError={onError}
      onLoad={handleLoad}
      draggable={false}
    />
  );
}
