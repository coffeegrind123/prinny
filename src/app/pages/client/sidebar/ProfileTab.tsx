import { Text } from 'folds';
import { SidebarItem, SidebarItemTooltip, SidebarAvatar } from '../../../components/sidebar';
import { UserAvatar } from '../../../components/user-avatar';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { getMxIdLocalPart, mxcUrlToHttp } from '../../../utils/matrix';
import { nameInitials } from '../../../utils/common';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { OwnAvatarPresence, OwnProfile } from '../../../features/own-profile';
import { useUserProfile } from '../../../hooks/useUserProfile';

export function ProfileTab() {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const userId = mx.getUserId()!;
  const profile = useUserProfile(userId);

  const displayName = profile.displayName ?? getMxIdLocalPart(userId) ?? userId;
  const avatarUrl = profile.avatarUrl
    ? (mxcUrlToHttp(mx, profile.avatarUrl, useAuthentication, 96, 96, 'crop') ?? undefined)
    : undefined;

  return (
    <OwnProfile position="Right" align="End" offset={8}>
      {({ triggerRef, cardOpen, settingsOpen, toggleCard }) => (
        <SidebarItem active={cardOpen || settingsOpen}>
          <SidebarItemTooltip tooltip="Your Profile">
            {(tooltipRef) => (
              <OwnAvatarPresence userId={userId} variant="Background">
                <SidebarAvatar
                  as="button"
                  ref={(node: HTMLButtonElement | null) => {
                    tooltipRef(node);
                    triggerRef.current = node;
                  }}
                  aria-haspopup="dialog"
                  aria-expanded={cardOpen}
                  onClick={toggleCard}
                >
                  <UserAvatar
                    userId={userId}
                    src={avatarUrl}
                    renderFallback={() => <Text size="H4">{nameInitials(displayName)}</Text>}
                  />
                </SidebarAvatar>
              </OwnAvatarPresence>
            )}
          </SidebarItemTooltip>
        </SidebarItem>
      )}
    </OwnProfile>
  );
}
