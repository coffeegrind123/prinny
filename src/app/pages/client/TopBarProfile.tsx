import { Avatar, Box, Icon, IconButton, Icons, Text, Tooltip, TooltipProvider } from 'folds';
import { UserAvatar } from '../../components/user-avatar';
import { PresenceStatus } from '../../components/presence';
import { OwnAvatarPresence, OwnProfile } from '../../features/own-profile';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { useUserProfile } from '../../hooks/useUserProfile';
import { useUserRichPresence } from '../../hooks/useUserRichPresence';
import { nameInitials } from '../../utils/common';
import { getMxIdLocalPart, mxcUrlToHttp } from '../../utils/matrix';
import { useOwnStatusLine } from '../../state/ownPresence';
import * as css from './TopBar.css';

/**
 * Your own avatar, name, status line and the settings button, in the top bar.
 * This is where `ProfileTab` goes when `topBarProfile` is on — the sidebar
 * drops its copy so there is only ever one way in.
 */
export function TopBarProfile() {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const userId = mx.getSafeUserId();
  const profile = useUserProfile(userId);
  const richPresence = useUserRichPresence(userId);

  const displayName = profile.displayName ?? getMxIdLocalPart(userId) ?? userId;
  const status = useOwnStatusLine(userId);
  const avatarUrl = profile.avatarUrl
    ? (mxcUrlToHttp(mx, profile.avatarUrl, useAuthentication, 64, 64, 'crop') ?? undefined)
    : undefined;

  return (
    <OwnProfile position="Bottom" align="Start" offset={4}>
      {({ triggerRef, cardOpen, settingsOpen, toggleCard, openSettings }) => (
        <Box className={css.Profile} alignItems="Center" gap="200" shrink="Yes">
          <Box
            as="button"
            type="button"
            ref={triggerRef}
            className={css.ProfileButton}
            alignItems="Center"
            gap="200"
            grow="Yes"
            aria-haspopup="dialog"
            aria-expanded={cardOpen}
            onClick={toggleCard}
          >
            <Box shrink="No">
              <OwnAvatarPresence userId={userId} variant="Background">
                <Avatar className={css.ProfileAvatar} size="300" radii="300">
                  <UserAvatar
                    userId={userId}
                    src={avatarUrl}
                    alt=""
                    renderFallback={() => <Text size="H5">{nameInitials(displayName)}</Text>}
                  />
                </Avatar>
              </OwnAvatarPresence>
            </Box>
            <Box className={css.ProfileText} direction="Column" gap="0">
              <Text size="L400" truncate>
                {displayName}
              </Text>
              {(status || richPresence) && (
                <PresenceStatus status={status || undefined} richPresence={richPresence} />
              )}
            </Box>
          </Box>
          <TooltipProvider
            position="Bottom"
            offset={4}
            tooltip={
              <Tooltip>
                <Text size="H5">User Settings</Text>
              </Tooltip>
            }
          >
            {(tooltipRef) => (
              <IconButton
                ref={tooltipRef}
                variant="Background"
                fill="None"
                size="300"
                onClick={openSettings}
                aria-label="User Settings"
                aria-pressed={settingsOpen}
              >
                <Icon size="200" src={Icons.Setting} filled={settingsOpen} />
              </IconButton>
            )}
          </TooltipProvider>
        </Box>
      )}
    </OwnProfile>
  );
}
