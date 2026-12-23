import { MouseEventHandler, useCallback, useMemo, useState } from 'react';
import { FocusTrap } from '../focus-trap';
import { isKeyHotkey } from '../../utils/is-hotkey';
import { Room } from 'matrix-js-sdk';
import {
  PopOut,
  config,
  Text,
  Chip,
  Icon,
  Icons,
  RectCords,
  Spinner,
  toRem,
  Box,
  Scroll,
  Avatar,
  color,
  Input,
} from 'folds';
import { Menu, MenuItem, MenuKind } from '../menu';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useCloseUserRoomProfile } from '../../state/hooks/userRoomProfile';
import { stopPropagation } from '../../utils/keyboard';
import { AsyncStatus, useAsyncCallback } from '../../hooks/useAsyncCallback';
import { factoryRoomIdByAtoZ } from '../../utils/sort';
import {
  useMutualRooms,
  useMutualRoomsSupport,
  useUnstableMutualRoomsSupport,
} from '../../hooks/useMutualRooms';
import { useRoomNavigate } from '../../hooks/useRoomNavigate';
import { useDirectRooms } from '../../pages/client/direct/useDirectRooms';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { useAllJoinedRoomsSet, useGetRoom } from '../../hooks/useGetRoom';
import { RoomAvatar, RoomIcon } from '../room-avatar';
import {
  getDirectRoomAvatarUrl,
  getMemberDisplayName,
  getRoomAvatarUrl,
  getRoomName,
} from '../../utils/room';
import { nameInitials } from '../../utils/common';
import { useIgnoredUsers } from '../../hooks/useIgnoredUsers';
import { CutoutCard } from '../cutout-card';
import { SettingTile } from '../setting-tile';
import { Membership } from '../../../types/matrix/room';
import { useRoom } from '../../hooks/useRoom';
import { errorMessage } from '../../utils/errorMessage';
import { useReportSupport } from '../../hooks/useReportSupport';
import { reportUser } from '../../utils/report';
import { getMxIdServer } from '../../utils/matrix';
import { ReportPrompt } from '../report-prompt';
import { BulkRedactPrompt } from '../bulk-redact';

type MutualRoomsData = {
  rooms: Room[];
  spaces: Room[];
  directs: Room[];
};

export function MutualRoomsChip({ userId }: { userId: string }) {
  const mx = useMatrixClient();
  const mutualRoomSupported = useMutualRoomsSupport();
  const mutualRoomUnstable = useUnstableMutualRoomsSupport();
  const mutualRoomsState = useMutualRooms(userId);
  const { navigateRoom, navigateSpace } = useRoomNavigate();
  const closeUserRoomProfile = useCloseUserRoomProfile();
  const directs = useDirectRooms();
  const useAuthentication = useMediaAuthentication();

  const allJoinedRooms = useAllJoinedRoomsSet();
  const getRoom = useGetRoom(allJoinedRooms);

  const [cords, setCords] = useState<RectCords>();

  const open: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setCords(evt.currentTarget.getBoundingClientRect());
  };

  const close = () => setCords(undefined);

  const mutual: MutualRoomsData = useMemo(() => {
    const data: MutualRoomsData = {
      rooms: [],
      spaces: [],
      directs: [],
    };

    if (mutualRoomsState.status === AsyncStatus.Success) {
      const mutualRooms = mutualRoomsState.data
        .sort(factoryRoomIdByAtoZ(mx))
        .map(getRoom)
        .filter((room) => !!room);
      mutualRooms.forEach((room) => {
        if (room.isSpaceRoom()) {
          data.spaces.push(room);
          return;
        }
        if (directs.includes(room.roomId)) {
          data.directs.push(room);
          return;
        }
        data.rooms.push(room);
      });
    }
    return data;
  }, [mutualRoomsState, getRoom, directs, mx]);

  if (
    userId === mx.getSafeUserId() ||
    (!mutualRoomSupported && !mutualRoomUnstable) ||
    mutualRoomsState.status === AsyncStatus.Error
  ) {
    return null;
  }

  const renderItem = (room: Room) => {
    const { roomId } = room;
    const dm = directs.includes(roomId);

    return (
      <MenuItem
        key={roomId}
        variant="Surface"
        fill="None"
        size="300"
        radii="300"
        style={{ paddingLeft: config.space.S100 }}
        onClick={() => {
          if (room.isSpaceRoom()) {
            navigateSpace(roomId);
          } else {
            navigateRoom(roomId);
          }
          closeUserRoomProfile();
        }}
        before={
          <Avatar size="200" radii={dm ? '400' : '300'}>
            {dm || room.isSpaceRoom() ? (
              <RoomAvatar
                roomId={room.roomId}
                src={
                  dm
                    ? getDirectRoomAvatarUrl(mx, room, 96, useAuthentication)
                    : getRoomAvatarUrl(mx, room, 96, useAuthentication)
                }
                alt={getRoomName(room)}
                renderFallback={() => (
                  <Text as="span" size="H6">
                    {nameInitials(getRoomName(room))}
                  </Text>
                )}
              />
            ) : (
              <RoomIcon size="100" joinRule={room.getJoinRule()} roomType={room.getType()} />
            )}
          </Avatar>
        }
      >
        <Text size="B300" truncate>
          {getRoomName(room)}
        </Text>
      </MenuItem>
    );
  };

  return (
    <PopOut
      anchor={cords}
      position="Bottom"
      align="Start"
      offset={4}
      content={
        mutualRoomsState.status === AsyncStatus.Success ? (
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              onDeactivate: close,
              clickOutsideDeactivates: true,
              escapeDeactivates: stopPropagation,
              isKeyForward: (evt: KeyboardEvent) => isKeyHotkey('arrowdown', evt),
              isKeyBackward: (evt: KeyboardEvent) => isKeyHotkey('arrowup', evt),
            }}
          >
            <Menu
              kind={MenuKind.Panel}
              aria-label="Mutual Rooms"
              style={{
                display: 'flex',
                maxWidth: toRem(200),
                maxHeight: '80vh',
              }}
            >
              <Box grow="Yes">
                <Scroll size="300" hideTrack>
                  <Box
                    direction="Column"
                    gap="400"
                    style={{ padding: config.space.S200, paddingRight: 0 }}
                  >
                    {mutual.spaces.length > 0 && (
                      <Box direction="Column" gap="100">
                        <Text style={{ paddingLeft: config.space.S100 }} size="L400">
                          Spaces
                        </Text>
                        {mutual.spaces.map(renderItem)}
                      </Box>
                    )}
                    {mutual.rooms.length > 0 && (
                      <Box direction="Column" gap="100">
                        <Text style={{ paddingLeft: config.space.S100 }} size="L400">
                          Rooms
                        </Text>
                        {mutual.rooms.map(renderItem)}
                      </Box>
                    )}
                    {mutual.directs.length > 0 && (
                      <Box direction="Column" gap="100">
                        <Text style={{ paddingLeft: config.space.S100 }} size="L400">
                          Direct Messages
                        </Text>
                        {mutual.directs.map(renderItem)}
                      </Box>
                    )}
                  </Box>
                </Scroll>
              </Box>
            </Menu>
          </FocusTrap>
        ) : null
      }
    >
      <Chip
        variant="SurfaceVariant"
        radii="Pill"
        before={mutualRoomsState.status === AsyncStatus.Loading && <Spinner size="50" />}
        disabled={
          mutualRoomsState.status !== AsyncStatus.Success || mutualRoomsState.data.length === 0
        }
        onClick={open}
        aria-haspopup="dialog"
        aria-expanded={!!cords}
        aria-pressed={!!cords}
      >
        <Text size="B300">
          {mutualRoomsState.status === AsyncStatus.Success &&
            `${mutualRoomsState.data.length} Mutual Rooms`}
          {mutualRoomsState.status === AsyncStatus.Loading && 'Mutual Rooms'}
        </Text>
      </Chip>
    </PopOut>
  );
}

export function IgnoredUserAlert() {
  return (
    <CutoutCard style={{ padding: config.space.S200 }} variant="Critical">
      <SettingTile>
        <Box direction="Column" gap="200">
          <Box gap="200" justifyContent="SpaceBetween">
            <Text size="L400">Blocked User</Text>
          </Box>
          <Box direction="Column">
            <Text size="T200">You do not receive any messages or invites from this user.</Text>
          </Box>
        </Box>
      </SettingTile>
    </CutoutCard>
  );
}

type OptionsChipProps = {
  userId: string;
  membership?: Membership;
  canInvite: boolean;
  canKick: boolean;
  canBan: boolean;
  canUnban: boolean;
  /** Show "Remove recent messages" (Element's bulk redact). */
  canRemoveMessages: boolean;
};

type ModerationAction = 'invite' | 'kick' | 'ban' | 'unban';

export function OptionsChip({
  userId,
  membership,
  canInvite,
  canKick,
  canBan,
  canUnban,
  canRemoveMessages,
}: OptionsChipProps) {
  const mx = useMatrixClient();
  const room = useRoom();
  const [cords, setCords] = useState<RectCords>();
  const [reason, setReason] = useState('');

  const open: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setCords(evt.currentTarget.getBoundingClientRect());
  };

  const close = () => setCords(undefined);

  const ignoredUsers = useIgnoredUsers();
  const ignored = ignoredUsers.includes(userId);

  const [ignoreState, toggleIgnore] = useAsyncCallback(
    useCallback(async () => {
      const users = ignoredUsers.filter((u) => u !== userId);
      if (!ignored) users.push(userId);
      await mx.setIgnoredUsers(users);
    }, [mx, ignoredUsers, userId, ignored]),
  );
  const ignoring = ignoreState.status === AsyncStatus.Loading;

  const isSelf = userId === mx.getSafeUserId();
  const [removeOpen, setRemoveOpen] = useState(false);

  const userReportApi = useReportSupport().user;
  const [reportOpen, setReportOpen] = useState(false);
  const ownServer = getMxIdServer(mx.getSafeUserId());
  const userServer = getMxIdServer(userId);
  const handleReport = useCallback(
    async (reportReason: string, block: boolean) => {
      if (!userReportApi) {
        return;
      }

      await reportUser(mx, userReportApi, userId, reportReason);
      if (block && !mx.getIgnoredUsers().includes(userId)) {
        await mx.setIgnoredUsers([...mx.getIgnoredUsers(), userId]);
      }
    },
    [mx, userReportApi, userId],
  );

  const [moderationState, moderate] = useAsyncCallback<void, Error, [ModerationAction]>(
    useCallback(
      async (action) => {
        const moderationReason = reason.trim() || undefined;
        if (action === 'invite') await mx.invite(room.roomId, userId, moderationReason);
        if (action === 'kick') await mx.kick(room.roomId, userId, moderationReason);
        if (action === 'ban') await mx.ban(room.roomId, userId, moderationReason);
        if (action === 'unban') await mx.unban(room.roomId, userId);
      },
      [mx, room, userId, reason],
    ),
  );
  const moderating = moderationState.status === AsyncStatus.Loading;
  const hasModerationActions =
    (canInvite && membership === Membership.Leave) ||
    (canKick && (membership === Membership.Join || membership === Membership.Invite)) ||
    (canBan && membership !== Membership.Ban) ||
    (canUnban && membership === Membership.Ban);

  const runModeration = (action: ModerationAction) => {
    moderate(action)
      .then(() => {
        setReason('');
        close();
      })
      .catch(() => undefined);
  };

  return (
    <>
      {reportOpen && (
        <ReportPrompt
          title="Report User"
          description={
            userServer && userServer !== ownServer
              ? `Your report goes to the admins of your server, ${ownServer}. ${userId} is on ${userServer}, so your admins may not be able to act on the account itself.`
              : `Your report goes to the admins of your server, ${ownServer ?? 'your homeserver'}.`
          }
          followUpLabel={ignored ? undefined : 'Also block this user'}
          onReport={handleReport}
          onDone={() => setReportOpen(false)}
          onCancel={() => setReportOpen(false)}
        />
      )}
      {removeOpen && (
        <BulkRedactPrompt
          room={room}
          userId={userId}
          displayName={getMemberDisplayName(room, userId) ?? userId}
          onClose={() => setRemoveOpen(false)}
        />
      )}
      <PopOut
        anchor={cords}
        position="Bottom"
        align="Start"
        offset={4}
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              onDeactivate: close,
              clickOutsideDeactivates: true,
              escapeDeactivates: stopPropagation,
              isKeyForward: (evt: KeyboardEvent) => isKeyHotkey('arrowdown', evt),
              isKeyBackward: (evt: KeyboardEvent) => isKeyHotkey('arrowup', evt),
            }}
          >
            <Menu kind={MenuKind.Panel} aria-label="More Options">
              <div style={{ padding: config.space.S100 }}>
                {!isSelf && (
                  <MenuItem
                    variant="Critical"
                    fill="None"
                    size="300"
                    radii="300"
                    onClick={() => {
                      toggleIgnore();
                      close();
                    }}
                    before={
                      ignoring ? (
                        <Spinner variant="Critical" size="50" />
                      ) : (
                        <Icon size="50" src={Icons.Prohibited} />
                      )
                    }
                    disabled={ignoring}
                  >
                    <Text size="B300">{ignored ? 'Unblock User' : 'Block User'}</Text>
                  </MenuItem>
                )}
                {!isSelf && userReportApi && (
                  <MenuItem
                    variant="Critical"
                    fill="None"
                    size="300"
                    radii="300"
                    onClick={() => {
                      setReportOpen(true);
                      close();
                    }}
                    before={<Icon size="50" src={Icons.Warning} />}
                  >
                    <Text size="B300">Report User</Text>
                  </MenuItem>
                )}
                {canRemoveMessages && (
                  <MenuItem
                    variant="Critical"
                    fill="None"
                    size="300"
                    radii="300"
                    onClick={() => {
                      setRemoveOpen(true);
                      close();
                    }}
                    before={<Icon size="50" src={Icons.Delete} />}
                  >
                    <Text size="B300">Remove Recent Messages</Text>
                  </MenuItem>
                )}
                {hasModerationActions && (
                  <Input
                    aria-label="Moderation reason"
                    placeholder="Reason (optional)"
                    value={reason}
                    onChange={(event) => setReason(event.currentTarget.value)}
                    variant="SurfaceVariant"
                    size="300"
                    radii="300"
                    disabled={moderating}
                  />
                )}
                {canInvite && membership === Membership.Leave && (
                  <MenuItem
                    variant="Surface"
                    fill="None"
                    size="300"
                    radii="300"
                    onClick={() => runModeration('invite')}
                    disabled={moderating}
                  >
                    <Text size="B300">Invite to Room</Text>
                  </MenuItem>
                )}
                {canKick &&
                  (membership === Membership.Join || membership === Membership.Invite) && (
                    <MenuItem
                      variant="Critical"
                      fill="None"
                      size="300"
                      radii="300"
                      onClick={() => runModeration('kick')}
                      disabled={moderating}
                    >
                      <Text size="B300">
                        {membership === Membership.Invite ? 'Cancel Invite' : 'Kick from Room'}
                      </Text>
                    </MenuItem>
                  )}
                {canBan && membership !== Membership.Ban && (
                  <MenuItem
                    variant="Critical"
                    fill="None"
                    size="300"
                    radii="300"
                    onClick={() => runModeration('ban')}
                    disabled={moderating}
                  >
                    <Text size="B300">Ban from Room</Text>
                  </MenuItem>
                )}
                {canUnban && membership === Membership.Ban && (
                  <MenuItem
                    variant="Critical"
                    fill="None"
                    size="300"
                    radii="300"
                    onClick={() => runModeration('unban')}
                    disabled={moderating}
                  >
                    <Text size="B300">Unban from Room</Text>
                  </MenuItem>
                )}
                {moderationState.status === AsyncStatus.Error && (
                  <Text
                    size="T200"
                    style={{ padding: config.space.S100, color: color.Critical.Main }}
                  >
                    {errorMessage(moderationState.error)}
                  </Text>
                )}
              </div>
            </Menu>
          </FocusTrap>
        }
      >
        <Chip
          variant="SurfaceVariant"
          radii="Pill"
          onClick={open}
          aria-label="More Options"
          aria-haspopup="dialog"
          aria-expanded={!!cords}
          aria-pressed={!!cords}
        >
          {ignoring || moderating ? (
            <Spinner variant="Secondary" size="50" />
          ) : (
            <Icon size="50" src={Icons.HorizontalDots} />
          )}
        </Chip>
      </PopOut>
    </>
  );
}
