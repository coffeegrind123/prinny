import { ReactNode } from 'react';
import { ContainerColor } from 'folds';
import { AvatarPresence, PresenceBadge } from '../../components/presence';
import { useOwnPresence } from '../../state/ownPresence';
import * as css from './styles.css';

type OwnAvatarPresenceProps = {
  userId: string;
  /** The surface the avatar lies on, which the badge is cut out of. */
  variant: ContainerColor;
  children: ReactNode;
};

/** Your avatar with your presence on it, as other people's avatars have theirs. */
export function OwnAvatarPresence({ userId, variant, children }: OwnAvatarPresenceProps) {
  const presence = useOwnPresence(userId);
  return (
    <AvatarPresence
      className={css.OwnAvatarPresence}
      variant={variant}
      badge={<PresenceBadge presence={presence.presence} size="300" />}
    >
      {children}
    </AvatarPresence>
  );
}
