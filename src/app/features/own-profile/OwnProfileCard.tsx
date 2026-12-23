import { forwardRef } from 'react';
import { Badge, Box, config, Icon, Icons, MainColor, Text } from 'folds';
import { Menu, MenuItem, MenuKind } from '../../components/menu';
import { UserHero, UserHeroName } from '../../components/user-profile/UserHero';
import { UserBiography } from '../../components/user-profile/UserBiography';
import { UserRichPresence } from '../../components/user-profile/UserRichPresence';
import { SettingsPages } from '../settings';
import { SegmentedPicker } from '../settings/menu/SegmentedPicker';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { Presence, useUserPresence } from '../../hooks/useUserPresence';
import { useUserProfile } from '../../hooks/useUserProfile';
import { useUserRichPresence } from '../../hooks/useUserRichPresence';
import { copyToClipboard } from '../../utils/dom';
import { getMxIdLocalPart, mxcUrlToHttp } from '../../utils/matrix';
import { saveChosenPresence, useChosenPresence, useOwnStatusLine } from '../../state/ownPresence';
import {
  getProfileBanner,
  getProfileBiography,
  getProfilePronouns,
} from '../../../types/matrix/profile';
import { SwitchAccount } from './SwitchAccount';
import * as css from './styles.css';

const presenceDot = (presence: Presence, variant: MainColor) => (
  <Badge
    size="200"
    variant={variant}
    fill={presence === Presence.Offline ? 'Soft' : 'Solid'}
    radii="Pill"
    data-presence={presence}
    aria-hidden
  />
);

const PRESENCE_OPTIONS = [
  {
    value: Presence.Online,
    name: 'Online',
    before: presenceDot(Presence.Online, 'Success'),
  },
  {
    value: Presence.Unavailable,
    name: 'Away',
    before: presenceDot(Presence.Unavailable, 'Warning'),
  },
  // Offline is what everyone else sees; to the user it is being invisible.
  {
    value: Presence.Offline,
    name: 'Invisible',
    before: presenceDot(Presence.Offline, 'Secondary'),
  },
];

type OwnProfileCardProps = {
  requestClose: () => void;
  openSettings: (page?: SettingsPages) => void;
};

/** Your own card: who you are to others, your presence, and the ways into your settings. */
export const OwnProfileCard = forwardRef<HTMLDivElement, OwnProfileCardProps>(
  ({ requestClose, openSettings }, ref) => {
    const mx = useMatrixClient();
    const useAuthentication = useMediaAuthentication();
    const userId = mx.getSafeUserId();
    const profile = useUserProfile(userId);
    const presence = useUserPresence(userId);
    const richPresence = useUserRichPresence(userId);
    const chosen = useChosenPresence();
    const status = useOwnStatusLine(userId);

    const displayName = profile.displayName ?? getMxIdLocalPart(userId) ?? userId;
    const avatarUrl = profile.avatarUrl
      ? (mxcUrlToHttp(mx, profile.avatarUrl, useAuthentication) ?? undefined)
      : undefined;
    const bannerMxc = getProfileBanner(profile.extended);
    const bannerUrl = bannerMxc
      ? (mxcUrlToHttp(mx, bannerMxc, useAuthentication) ?? undefined)
      : undefined;
    const biography = getProfileBiography(profile.extended);
    const pronouns = getProfilePronouns(profile.extended)
      .map((pronoun) => pronoun.summary)
      .join(', ');

    return (
      <Menu
        kind={MenuKind.Panel}
        ref={ref}
        role="dialog"
        aria-label="Your Profile"
        tabIndex={-1}
        className={css.OwnProfileCard}
      >
        <UserHero
          userId={userId}
          avatarUrl={avatarUrl}
          bannerUrl={bannerUrl}
          profileLoaded={profile.loaded}
          presence={presence && presence.lastActiveTs !== 0 ? presence : undefined}
          status={status || undefined}
        />
        <Box direction="Column" gap="300" style={{ padding: config.space.S400 }}>
          <UserHeroName displayName={displayName} userId={userId} pronouns={pronouns} />
          {biography && <UserBiography biography={biography} />}
          {richPresence && <UserRichPresence presence={richPresence} />}
          <SegmentedPicker
            label="Presence"
            options={PRESENCE_OPTIONS}
            value={chosen}
            onChange={(next) => {
              saveChosenPresence(mx, next).catch(() => undefined);
            }}
            fill
          />
        </Box>
        <Box direction="Column" gap="100" style={{ padding: config.space.S100, paddingTop: 0 }}>
          <MenuItem
            size="300"
            radii="300"
            before={<Icon size="100" src={Icons.Pencil} />}
            onClick={() => openSettings(SettingsPages.Profile)}
          >
            <Text size="B400">Edit Profile</Text>
          </MenuItem>
          <MenuItem
            size="300"
            radii="300"
            before={<Icon size="100" src={Icons.Setting} />}
            onClick={() => openSettings()}
          >
            <Text size="B400">User Settings</Text>
          </MenuItem>
          <MenuItem
            size="300"
            radii="300"
            before={<Icon size="100" src={Icons.User} />}
            onClick={() => {
              copyToClipboard(userId);
              requestClose();
            }}
          >
            <Text size="B400">Copy User ID</Text>
          </MenuItem>
          <SwitchAccount />
        </Box>
      </Menu>
    );
  },
);
