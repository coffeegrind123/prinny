import { useNavigate } from 'react-router-dom';
import { Room } from 'matrix-js-sdk';
import {
  Avatar,
  Box,
  Button,
  Icon,
  IconButton,
  Icons,
  Scroll,
  Spinner,
  Text,
  color,
  config,
} from 'folds';
import {
  Page,
  PageContent,
  PageContentCenter,
  PageHeader,
  PageHero,
  PageHeroEmpty,
  PageHeroSection,
} from '../../components/page';
import { BackRouteHandler } from '../../components/BackRouteHandler';
import { RoomAvatar } from '../../components/room-avatar';
import { Time } from '../../components/message/Time';
import { UnreadBadge } from '../../components/unread-badge';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { ScreenSize, useScreenSizeContext } from '../../hooks/useScreenSize';
import { useRoomsByActivity } from '../../hooks/useRoomsByActivity';
import { useRoomName } from '../../hooks/useRoomMeta';
import { useRoomLatestRenderedEvent } from '../../hooks/useRoomLatestRenderedEvent';
import { AsyncStatus } from '../../hooks/useAsyncCallback';
import { useSetting } from '../../state/hooks/settings';
import { settingsAtom } from '../../state/settings';
import { archivedToUnreadAtom } from '../../state/room/roomToUnread';
import { useRoomUnread } from '../../state/hooks/unread';
import { getDirectRoomAvatarUrl } from '../../utils/room';
import { getCanonicalAliasOrRoomId, guessDmRoomUserId } from '../../utils/matrix';
import { nameInitials } from '../../utils/common';
import { getDirectRoomPath } from '../../pages/pathUtils';
import { useArchivedDirectRooms, useDirectArchiveToggle } from './useDirectArchive';
import { ArchiveIcon } from './icons';

function ArchivedDirect({ room }: { room: Room }) {
  const mx = useMatrixClient();
  const navigate = useNavigate();
  const useAuthentication = useMediaAuthentication();
  const name = useRoomName(room);
  const latestEvent = useRoomLatestRenderedEvent(room);
  const [hour24Clock] = useSetting(settingsAtom, 'hour24Clock');
  const [dateFormatString] = useSetting(settingsAtom, 'dateFormatString');
  const unread = useRoomUnread(room.roomId, archivedToUnreadAtom);
  const { state, toggle } = useDirectArchiveToggle(room.roomId);
  // the row stays until the sync brings the change
  const unarchiving = state.status === AsyncStatus.Loading || state.status === AsyncStatus.Success;

  return (
    <Box
      alignItems="Center"
      gap="300"
      style={{
        padding: `${config.space.S300} ${config.space.S200}`,
        borderBottom: `${config.borderWidth.B300} solid ${color.Surface.ContainerLine}`,
      }}
    >
      <Box grow="Yes" gap="300" alignItems="Center" style={{ minWidth: 0 }}>
        <Avatar size="400">
          <RoomAvatar
            roomId={room.roomId}
            colorId={guessDmRoomUserId(room, mx.getSafeUserId())}
            src={getDirectRoomAvatarUrl(mx, room, 96, useAuthentication)}
            alt={name}
            renderFallback={() => (
              <Text as="span" size="H6">
                {nameInitials(name)}
              </Text>
            )}
          />
        </Avatar>
        <Box grow="Yes" direction="Column" style={{ minWidth: 0 }}>
          <Text size="T300" truncate>
            <b>{name}</b>
          </Text>
          {latestEvent && (
            <Time
              size="T200"
              priority="300"
              ts={latestEvent.getTs()}
              hour24Clock={hour24Clock}
              dateFormatString={dateFormatString}
            />
          )}
          {state.status === AsyncStatus.Error && (
            <Text size="T200" style={{ color: color.Critical.Main }}>
              Unarchiving failed, try again.
            </Text>
          )}
        </Box>
      </Box>
      <Box gap="200" shrink="No" alignItems="Center">
        {unread && <UnreadBadge highlight={unread.highlight > 0} count={unread.total} />}
        <Button
          onClick={toggle}
          size="300"
          variant="Secondary"
          fill="Soft"
          radii="300"
          disabled={unarchiving}
          before={unarchiving ? <Spinner variant="Secondary" size="100" /> : undefined}
        >
          <Text size="B300">Unarchive</Text>
        </Button>
        <Button
          onClick={() => navigate(getDirectRoomPath(getCanonicalAliasOrRoomId(mx, room.roomId)))}
          size="300"
          variant="Primary"
          fill="Solid"
          radii="300"
        >
          <Text size="B300">Open</Text>
        </Button>
      </Box>
    </Box>
  );
}

/** The archived DMs, most recently active first. */
export function ArchivedDirectsPage() {
  const mx = useMatrixClient();
  const screenSize = useScreenSizeContext();
  const archived = useRoomsByActivity(mx, useArchivedDirectRooms());

  return (
    <Page>
      <PageHeader balance>
        <Box grow="Yes" gap="200">
          <Box grow="Yes" basis="No">
            {screenSize === ScreenSize.Mobile && (
              <BackRouteHandler>
                {(onBack) => (
                  <IconButton onClick={onBack} aria-label="Back">
                    <Icon src={Icons.ArrowLeft} />
                  </IconButton>
                )}
              </BackRouteHandler>
            )}
          </Box>
          <Box alignItems="Center" gap="200">
            {screenSize !== ScreenSize.Mobile && <Icon size="400" src={ArchiveIcon} />}
            <Text as="h1" size="H3" truncate>
              Archived
            </Text>
          </Box>
          <Box grow="Yes" basis="No" />
        </Box>
      </PageHeader>
      <Box grow="Yes">
        <Scroll hideTrack visibility="Hover">
          <PageContent>
            <PageContentCenter>
              {archived.length === 0 ? (
                <PageHeroEmpty>
                  <PageHeroSection>
                    <PageHero
                      icon={<Icon size="600" src={ArchiveIcon} />}
                      title="No Archived Chats"
                      subTitle="Archive a direct message from its menu to keep it here, without notifications or unread counts."
                    />
                  </PageHeroSection>
                </PageHeroEmpty>
              ) : (
                <Box direction="Column">
                  {archived.map((roomId) => {
                    const room = mx.getRoom(roomId);
                    return room && <ArchivedDirect key={roomId} room={room} />;
                  })}
                </Box>
              )}
            </PageContentCenter>
          </PageContent>
        </Scroll>
      </Box>
    </Page>
  );
}
