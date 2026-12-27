import classNames from 'classnames';
import { MouseEventHandler, forwardRef, useEffect, useState, useRef } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { FocusTrap } from '../../components/focus-trap';
import {
  Box,
  Avatar,
  Text,
  Overlay,
  OverlayCenter,
  OverlayBackdrop,
  IconButton,
  Icon,
  Icons,
  Tooltip,
  TooltipProvider,
  toRem,
  config,
  Line,
  PopOut,
  RectCords,
  Badge,
  Spinner,
  IconSrc,
} from 'folds';
import { Menu, MenuItem } from '../../components/menu';
import { useNavigate } from 'react-router-dom';
import { Room } from 'matrix-js-sdk';
import { PageHeader } from '../../components/page';
import { RoomAvatar, RoomIcon } from '../../components/room-avatar';
import { UseStateProvider } from '../../components/UseStateProvider';
import { RoomTopicViewer } from '../../components/room-topic-viewer';
import { StateEvent } from '../../../types/matrix/room';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useIsDirectRoom, useRoom } from '../../hooks/useRoom';
import { useSetting } from '../../state/hooks/settings';
import { settingsAtom } from '../../state/settings';
import { useSpaceOptionally } from '../../hooks/useSpace';
import { getHomeSearchPath, getSpaceSearchPath, withSearchParam } from '../../pages/pathUtils';
import {
  getCanonicalAliasOrRoomId,
  getMxIdLocalPart,
  guessDmRoomUserId,
  isRoomAlias,
  mxcUrlToHttp,
} from '../../utils/matrix';
import { getMemberAvatarMxc, getMemberDisplayName } from '../../utils/room';
import { InlineUsername } from '../../components/message/layout';
import { UserAvatar } from '../../components/user-avatar';
import { useUserPresence } from '../../hooks/useUserPresence';
import { AvatarPresence, PresenceBadge } from '../../components/presence';
import { roomSearchFocusRequestAtom, roomSearchOpenAtom } from '../../state/roomSearch';
import { roomGalleryOpenAtom } from '../../state/roomGallery';
import { _SearchPathSearchParams } from '../../pages/paths';
import * as css from './RoomViewHeader.css';
import { useDesign } from '../../design/useDesign';
import { Design } from '../../design/scope';
import { useRoomUnread } from '../../state/hooks/unread';
import { usePowerLevelsContext } from '../../hooks/usePowerLevels';
import { markAsRead } from '../../utils/notifications';
import { roomToUnreadAtom } from '../../state/room/roomToUnread';
import { copyToClipboard } from '../../utils/dom';
import { nameInitials } from '../../utils/common';
import { LeaveRoomPrompt } from '../../components/leave-room-prompt';
import { useRoomAvatar, useRoomName, useRoomTopic } from '../../hooks/useRoomMeta';
import { ScreenSize, useScreenSizeContext } from '../../hooks/useScreenSize';
import { stopPropagation } from '../../utils/keyboard';
import { getMatrixToRoom } from '../../plugins/matrix-to';
import { getViaServers } from '../../plugins/via-servers';
import { BackRouteHandler } from '../../components/BackRouteHandler';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { useUserProfileClick } from '../../hooks/useUserProfileClick';
import { useRoomPinnedEvents } from '../../hooks/useRoomPinnedEvents';
import { RoomPinMenu } from './room-pin-menu';
import { threadViewAtom } from '../../state/threadView';
import { useRoomThreadUnreads } from '../../state/threadUnreads';
import { sumThreadUnreads } from '../../utils/threads';
import { RoomBookmarkMenu } from './room-bookmark-menu';
import { ArchiveDirectMenuItem } from '../direct-archive';
import { ReportRoomMenuItem } from '../../components/report-prompt';
import { useOpenRoomSettings } from '../../state/hooks/roomSettings';
import { RoomNotificationModeSwitcher } from '../../components/RoomNotificationSwitcher';
import {
  RoomMediaPreviewSwitcher,
  getRoomMediaPreviewIcon,
  useRoomMediaPreviewChoice,
} from '../../components/RoomMediaPreviewSwitcher';
import {
  getRoomNotificationMode,
  getRoomNotificationModeIcon,
  useRoomsNotificationPreferencesContext,
} from '../../hooks/useRoomsNotificationPreferences';
import { JumpToTime } from './jump-to-time';
import { PollHistoryPrompt } from './poll/PollHistoryPrompt';
import { RoomFilesPrompt } from './files/RoomFilesPrompt';
import { RoomWidgetsPrompt } from './widgets/RoomWidgetsPrompt';
import { ExportPrompt } from './export/ExportPrompt';
import { useRoomNavigate } from '../../hooks/useRoomNavigate';
import { useRoomCreators } from '../../hooks/useRoomCreators';
import { useRoomPermissions } from '../../hooks/useRoomPermissions';
import { InviteUserPrompt } from '../../components/invite-user-prompt';
import { ContainerColor } from '../../styles/ContainerColor.css';
import { darkTheme } from '../../../colors.css';
import { onDarkFontWeight } from '../../../config.css';
import { RoomSettingsPage } from '../../state/roomSettings';
import { useCallEmbed, useCallStart, useCallStartPreferences } from '../../hooks/useCallEmbed';
import { useLivekitSupport } from '../../hooks/useLivekitSupport';
import { webRTCSupported } from '../../utils/rtc';
import {
  UnencryptedBadge,
  UnencryptedIcon,
  useUnencryptedWarning,
} from '../../components/unencrypted-indicator';
import { callChatAtom, callIdleAtom } from '../../state/callEmbed';
import { useCallParticipantActivity } from '../../hooks/useCallSpeakers';
import { CallEmbed } from '../../plugins/call/CallEmbed';
import { usePrivateReceipt } from '../../hooks/usePrivateReceipt';

type RoomMenuProps = {
  room: Room;
  requestClose: () => void;
  /** Rows for header buttons that a phone's header has no width for. */
  headerActions?: { label: string; icon: IconSrc; onClick: () => void; disabled?: boolean }[];
};
const RoomMenu = forwardRef<HTMLDivElement, RoomMenuProps>(
  ({ room, requestClose, headerActions }, ref) => {
    const mx = useMatrixClient();
    const isPrivateReceipt = usePrivateReceipt();
    const unread = useRoomUnread(room.roomId, roomToUnreadAtom);
    const powerLevels = usePowerLevelsContext();
    const creators = useRoomCreators(room);

    const permissions = useRoomPermissions(creators, powerLevels);
    const canInvite = permissions.action('invite', mx.getSafeUserId());
    const notificationPreferences = useRoomsNotificationPreferencesContext();
    const notificationMode = getRoomNotificationMode(notificationPreferences, room.roomId);
    const mediaPreviewChoice = useRoomMediaPreviewChoice(room);
    const { navigateRoom } = useRoomNavigate();

    const [invitePrompt, setInvitePrompt] = useState(false);
    const setGalleryOpen = useSetAtom(roomGalleryOpenAtom);

    const handleOpenGallery = () => {
      setGalleryOpen(true);
      requestClose();
    };

    const setThreadView = useSetAtom(threadViewAtom);
    const handleOpenThreads = () => {
      setThreadView({ roomId: room.roomId });
      requestClose();
    };

    const handleMarkAsRead = () => {
      markAsRead(mx, room.roomId, isPrivateReceipt(room.roomId));
      requestClose();
    };

    const handleInvite = () => {
      setInvitePrompt(true);
    };

    const handleCopyLink = () => {
      const roomIdOrAlias = getCanonicalAliasOrRoomId(mx, room.roomId);
      const viaServers = isRoomAlias(roomIdOrAlias) ? undefined : getViaServers(room);
      copyToClipboard(getMatrixToRoom(roomIdOrAlias, viaServers));
      requestClose();
    };

    const openSettings = useOpenRoomSettings();
    const parentSpace = useSpaceOptionally();
    const handleOpenSettings = () => {
      openSettings(room.roomId, parentSpace?.roomId);
      requestClose();
    };

    return (
      <Menu ref={ref} style={{ maxWidth: toRem(160), width: '100vw' }}>
        {invitePrompt && (
          <InviteUserPrompt
            room={room}
            requestClose={() => {
              setInvitePrompt(false);
              requestClose();
            }}
          />
        )}
        <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
          <MenuItem
            onClick={handleMarkAsRead}
            size="300"
            after={<Icon size="100" src={Icons.CheckTwice} />}
            radii="300"
            disabled={!unread}
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Mark as Read
            </Text>
          </MenuItem>
          <RoomNotificationModeSwitcher roomId={room.roomId} value={notificationMode}>
            {(handleOpen, opened, changing) => (
              <MenuItem
                size="300"
                after={
                  changing ? (
                    <Spinner size="100" variant="Secondary" />
                  ) : (
                    <Icon size="100" src={getRoomNotificationModeIcon(notificationMode)} />
                  )
                }
                radii="300"
                aria-haspopup="menu"
                aria-expanded={opened}
                aria-pressed={opened}
                onClick={handleOpen}
              >
                <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                  Notifications
                </Text>
              </MenuItem>
            )}
          </RoomNotificationModeSwitcher>
          <ArchiveDirectMenuItem roomId={room.roomId} requestClose={requestClose} />
          <RoomMediaPreviewSwitcher room={room}>
            {(handleOpen, opened, changing) => (
              <MenuItem
                size="300"
                after={
                  changing ? (
                    <Spinner size="100" variant="Secondary" />
                  ) : (
                    <Icon size="100" src={getRoomMediaPreviewIcon(mediaPreviewChoice)} />
                  )
                }
                radii="300"
                aria-haspopup="menu"
                aria-expanded={opened}
                aria-pressed={opened}
                onClick={handleOpen}
              >
                <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                  Media Previews
                </Text>
              </MenuItem>
            )}
          </RoomMediaPreviewSwitcher>
        </Box>
        <Line variant="Surface" size="300" />
        {!!headerActions?.length && (
          <>
            <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
              {headerActions.map(({ label, icon, onClick, disabled }) => (
                <MenuItem
                  key={label}
                  size="300"
                  after={<Icon size="100" src={icon} />}
                  radii="300"
                  disabled={disabled}
                  onClick={() => {
                    requestClose();
                    onClick();
                  }}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    {label}
                  </Text>
                </MenuItem>
              ))}
            </Box>
            <Line variant="Surface" size="300" />
          </>
        )}
        <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
          <MenuItem
            onClick={handleInvite}
            variant="Primary"
            fill="None"
            size="300"
            after={<Icon size="100" src={Icons.UserPlus} />}
            radii="300"
            aria-pressed={invitePrompt}
            disabled={!canInvite}
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Invite
            </Text>
          </MenuItem>
          <MenuItem
            onClick={handleCopyLink}
            size="300"
            after={<Icon size="100" src={Icons.Link} />}
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Copy Link
            </Text>
          </MenuItem>
          <MenuItem
            onClick={handleOpenSettings}
            size="300"
            after={<Icon size="100" src={Icons.Setting} />}
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Room Settings
            </Text>
          </MenuItem>
          <UseStateProvider initial={false}>
            {(promptWidgets, setPromptWidgets) => (
              <>
                <MenuItem
                  onClick={() => setPromptWidgets(true)}
                  size="300"
                  after={<Icon size="100" src={Icons.Category} />}
                  radii="300"
                  aria-pressed={promptWidgets}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    Widgets
                  </Text>
                </MenuItem>
                {promptWidgets && (
                  <RoomWidgetsPrompt
                    room={room}
                    requestClose={() => {
                      setPromptWidgets(false);
                      requestClose();
                    }}
                  />
                )}
              </>
            )}
          </UseStateProvider>
          <MenuItem
            onClick={handleOpenThreads}
            size="300"
            after={<Icon size="100" src={Icons.Thread} />}
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Threads
            </Text>
          </MenuItem>
          <MenuItem
            onClick={handleOpenGallery}
            size="300"
            after={<Icon size="100" src={Icons.Photo} />}
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Media Gallery
            </Text>
          </MenuItem>
          <UseStateProvider initial={false}>
            {(promptFiles, setPromptFiles) => (
              <>
                <MenuItem
                  onClick={() => setPromptFiles(true)}
                  size="300"
                  after={<Icon size="100" src={Icons.File} />}
                  radii="300"
                  aria-pressed={promptFiles}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    Files
                  </Text>
                </MenuItem>
                {promptFiles && (
                  <RoomFilesPrompt
                    room={room}
                    requestClose={() => {
                      setPromptFiles(false);
                      requestClose();
                    }}
                  />
                )}
              </>
            )}
          </UseStateProvider>
          <UseStateProvider initial={false}>
            {(promptExport, setPromptExport) => (
              <>
                <MenuItem
                  onClick={() => setPromptExport(true)}
                  size="300"
                  after={<Icon size="100" src={Icons.Download} />}
                  radii="300"
                  aria-pressed={promptExport}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    Export Chat
                  </Text>
                </MenuItem>
                {promptExport && (
                  <ExportPrompt
                    room={room}
                    requestClose={() => {
                      setPromptExport(false);
                      requestClose();
                    }}
                  />
                )}
              </>
            )}
          </UseStateProvider>
          <UseStateProvider initial={false}>
            {(promptPolls, setPromptPolls) => (
              <>
                <MenuItem
                  onClick={() => setPromptPolls(true)}
                  size="300"
                  after={<Icon size="100" src={Icons.Bulb} />}
                  radii="300"
                  aria-pressed={promptPolls}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    Polls
                  </Text>
                </MenuItem>
                {promptPolls && (
                  <PollHistoryPrompt
                    room={room}
                    requestClose={() => {
                      setPromptPolls(false);
                      requestClose();
                    }}
                  />
                )}
              </>
            )}
          </UseStateProvider>
          <UseStateProvider initial={false}>
            {(promptJump, setPromptJump) => (
              <>
                <MenuItem
                  onClick={() => setPromptJump(true)}
                  size="300"
                  after={<Icon size="100" src={Icons.RecentClock} />}
                  radii="300"
                  aria-pressed={promptJump}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    Jump to Time
                  </Text>
                </MenuItem>
                {promptJump && (
                  <JumpToTime
                    onSubmit={(eventId) => {
                      setPromptJump(false);
                      navigateRoom(room.roomId, eventId);
                      requestClose();
                    }}
                    onCancel={() => setPromptJump(false)}
                  />
                )}
              </>
            )}
          </UseStateProvider>
        </Box>
        <Line variant="Surface" size="300" />
        <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
          <ReportRoomMenuItem roomId={room.roomId} requestClose={requestClose} />
          <UseStateProvider initial={false}>
            {(promptLeave, setPromptLeave) => (
              <>
                <MenuItem
                  onClick={() => setPromptLeave(true)}
                  variant="Critical"
                  fill="None"
                  size="300"
                  after={<Icon size="100" src={Icons.ArrowGoLeft} />}
                  radii="300"
                  aria-pressed={promptLeave}
                >
                  <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
                    Leave Room
                  </Text>
                </MenuItem>
                {promptLeave && (
                  <LeaveRoomPrompt
                    roomId={room.roomId}
                    onDone={requestClose}
                    onCancel={() => setPromptLeave(false)}
                  />
                )}
              </>
            )}
          </UseStateProvider>
        </Box>
      </Menu>
    );
  },
);

/**
 * Opens the room's thread list, or closes the thread panel if it is open.
 * The badge counts unread thread messages, highlighted when one mentions you.
 */
function RoomThreadsButton({ room }: { room: Room }) {
  const [threadView, setThreadView] = useAtom(threadViewAtom);
  const open = threadView?.roomId === room.roomId;
  const unreads = useRoomThreadUnreads(room.roomId);
  const { total, highlight } = sumThreadUnreads(unreads.values());

  return (
    <TooltipProvider
      position="Bottom"
      offset={4}
      tooltip={
        <Tooltip>
          <Text>{total > 0 ? `Threads (${total} unread)` : 'Threads'}</Text>
        </Tooltip>
      }
    >
      {(triggerRef) => (
        <IconButton
          fill="None"
          ref={triggerRef}
          style={{ position: 'relative' }}
          onClick={() => setThreadView(open ? undefined : { roomId: room.roomId })}
          aria-pressed={open}
          aria-label={total > 0 ? `Threads, ${total} unread` : 'Threads'}
        >
          {total > 0 && (
            <Badge
              style={{ position: 'absolute', left: toRem(3), top: toRem(3) }}
              variant={highlight > 0 ? 'Success' : 'Secondary'}
              size="200"
              fill="Solid"
              radii="Pill"
            />
          )}
          <Icon size="400" src={total > 0 ? Icons.ThreadUnread : Icons.Thread} filled={open} />
        </IconButton>
      )}
    </TooltipProvider>
  );
}

function CallButton({
  livekitSupported,
  hasCallPermission,
  voiceOnly,
}: {
  livekitSupported: boolean;
  hasCallPermission: boolean;
  /** The video button is in the menu instead. */
  voiceOnly?: boolean;
}) {
  const room = useRoom();
  const direct = useIsDirectRoom();

  const callEmbed = useCallEmbed();
  const startCall = useCallStart(direct);
  const startPreferences = useCallStartPreferences();
  const callStarted = callEmbed && callEmbed.roomId === room.roomId;
  const inAnotherCall = callEmbed && !callStarted;

  const callBlocked = !livekitSupported || !hasCallPermission;
  const disabled = !!(inAnotherCall || callStarted || callBlocked);

  const blockerTooltip = () => {
    if (inAnotherCall) return 'Already in another call — End the current call to join!';
    if (!livekitSupported)
      return 'Your homeserver does not advertise a LiveKit/MatrixRTC focus, so calls cannot be started.';
    if (!hasCallPermission) return 'You do not have permission to start a call in this room.';
    return null;
  };
  const blocker = blockerTooltip();

  const startVoice = () => {
    if (disabled) return;
    startCall(room, startPreferences(false));
  };
  const startVideo = () => {
    if (disabled) return;
    startCall(room, startPreferences(true));
  };

  return (
    <>
      <TooltipProvider
        position="Bottom"
        offset={4}
        tooltip={
          <Tooltip>
            <Text size="L400">{blocker ?? 'Start voice call'}</Text>
          </Tooltip>
        }
      >
        {(triggerRef) => (
          <IconButton
            variant="Surface"
            fill="None"
            ref={triggerRef}
            onClick={startVoice}
            disabled={disabled}
            aria-label="Start voice call"
          >
            <Icon size="400" src={Icons.Phone} />
          </IconButton>
        )}
      </TooltipProvider>
      {!voiceOnly && (
        <TooltipProvider
          position="Bottom"
          offset={4}
          tooltip={
            <Tooltip>
              <Text size="L400">{blocker ?? 'Start video call'}</Text>
            </Tooltip>
          }
        >
          {(triggerRef) => (
            <IconButton
              variant="Surface"
              fill="None"
              ref={triggerRef}
              onClick={startVideo}
              disabled={disabled}
              aria-label="Start video call"
            >
              <Icon size="400" src={Icons.VideoCamera} />
            </IconButton>
          )}
        </TooltipProvider>
      )}
    </>
  );
}

const SCREEN_SHARE_VIDEO = '[data-video-fit][data-id$=":screen-share"] video';

/** Resolution of the shared screen, read from the call's video element (e.g. "720p"). */
function useStreamQuality(embed?: CallEmbed): string | undefined {
  const [quality, setQuality] = useState<string>();

  useEffect(() => {
    if (!embed) {
      setQuality(undefined);
      return undefined;
    }
    // videoHeight changes without any DOM mutation, so poll rather than observe.
    const update = () => {
      const video = embed.document?.querySelector<HTMLVideoElement>(SCREEN_SHARE_VIDEO);
      const height = video?.videoHeight;
      setQuality(height ? `${height}p` : undefined);
    };
    update();
    const timer = setInterval(update, 2000);
    return () => clearInterval(timer);
  }, [embed]);

  return quality;
}

function CallChatToggleButton() {
  const [chat, setChat] = useAtom(callChatAtom);

  return (
    <TooltipProvider
      position="Bottom"
      offset={4}
      tooltip={
        <Tooltip>
          <Text>{chat ? 'Close Chat' : 'Open Chat'}</Text>
        </Tooltip>
      }
    >
      {(triggerRef) => (
        <IconButton
          fill="None"
          ref={triggerRef}
          onClick={() => setChat(!chat)}
          aria-pressed={chat}
          aria-label="Toggle chat"
        >
          <Icon size="400" src={Icons.Message} filled={chat} />
        </IconButton>
      )}
    </TooltipProvider>
  );
}

export function RoomViewHeader({ callView }: { callView?: boolean }) {
  const navigate = useNavigate();
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const screenSize = useScreenSizeContext();
  const room = useRoom();
  const space = useSpaceOptionally();
  const powerLevels = usePowerLevelsContext();
  const creators = useRoomCreators(room);
  const permissions = useRoomPermissions(creators, powerLevels);

  const hasCallPermission = permissions.stateEvent(
    StateEvent.GroupCallMemberPrefix,
    mx.getSafeUserId(),
  );
  const livekitSupported = useLivekitSupport();
  const rtcSupported = webRTCSupported();

  const [menuAnchor, setMenuAnchor] = useState<RectCords>();
  const [pinMenuAnchor, setPinMenuAnchor] = useState<RectCords>();
  const [bookmarkMenuAnchor, setBookmarkMenuAnchor] = useState<RectCords>();
  const direct = useIsDirectRoom();

  const [callRedesign] = useSetting(settingsAtom, 'callControlsRedesign');
  const redesignedCall = !!callView && callRedesign;
  const callIdle = useAtomValue(callIdleAtom);
  const embed = useCallEmbed();
  const { screenSharers } = useCallParticipantActivity(
    redesignedCall && embed?.roomId === room.roomId ? embed : undefined,
  );
  const [sharerId] = Array.from(screenSharers);
  const sharerName = sharerId
    ? (getMemberDisplayName(room, sharerId) ?? getMxIdLocalPart(sharerId) ?? sharerId)
    : undefined;
  const sharerAvatarMxc = sharerId ? getMemberAvatarMxc(room, sharerId) : undefined;
  const sharerAvatarUrl = sharerAvatarMxc
    ? (mxcUrlToHttp(mx, sharerAvatarMxc, useAuthentication, 48, 48, 'crop') ?? undefined)
    : undefined;
  const streamQuality = useStreamQuality(sharerId ? embed : undefined);

  const pinnedEvents = useRoomPinnedEvents(room);
  const avatarMxc = useRoomAvatar(room, direct);
  const name = useRoomName(room);
  const unencrypted = useUnencryptedWarning(room);
  const topic = useRoomTopic(room);
  const canEditTopic = permissions.stateEvent(StateEvent.RoomTopic, mx.getSafeUserId());
  const handleTopicChange = (newTopic: string) =>
    mx.sendStateEvent(room.roomId, StateEvent.RoomTopic as any, { topic: newTopic });
  const avatarUrl = avatarMxc
    ? (mxcUrlToHttp(mx, avatarMxc, useAuthentication, 96, 96, 'crop') ?? undefined)
    : undefined;

  const [peopleDrawer, setPeopleDrawer] = useSetting(settingsAtom, 'isPeopleDrawer');

  const dmUserId = direct ? guessDmRoomUserId(room, mx.getSafeUserId()) : undefined;
  const dmUserPresence = useUserPresence(dmUserId ?? '');

  const [searchOpen, setSearchOpen] = useAtom(roomSearchOpenAtom);
  const requestSearchFocus = useSetAtom(roomSearchFocusRequestAtom);
  const [galleryOpen, setGalleryOpen] = useAtom(roomGalleryOpenAtom);
  const handleGalleryClick = () => {
    // A gallery of a call is not a thing; the button is not rendered there.
    setGalleryOpen((open) => !open);
  };
  const handleSearchClick = () => {
    if (callView) {
      // No right-side drawer in call view — fall back to the global search page.
      const searchParams: _SearchPathSearchParams = {
        rooms: room.roomId,
      };
      const path = space
        ? getSpaceSearchPath(getCanonicalAliasOrRoomId(mx, space.roomId))
        : getHomeSearchPath();
      navigate(withSearchParam(path, searchParams));
      return;
    }
    // Both branches land on the same component — the members drawer, which
    // searches people and messages together. Desktop reveals it as the side
    // panel; below that it opens full-screen over the timeline. Only the
    // presentation differs, so the button means the same thing at every width.
    if (screenSize === ScreenSize.Desktop) {
      // Open it if needed and put the caret in its search box, so the toolbar
      // button is a real entry point rather than the search being reachable
      // only by opening the member list and noticing the field.
      setPeopleDrawer(true);
      requestSearchFocus((n) => n + 1);
      return;
    }
    setSearchOpen((open) => {
      // Focus only when opening; toggling shut should not pull the caret back.
      if (!open) requestSearchFocus((n) => n + 1);
      return !open;
    });
  };

  const handleOpenMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setMenuAnchor(evt.currentTarget.getBoundingClientRect());
  };

  const handleOpenPinMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setPinMenuAnchor(evt.currentTarget.getBoundingClientRect());
  };

  const handleOpenBookmarkMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    setBookmarkMenuAnchor(evt.currentTarget.getBoundingClientRect());
  };

  // Eight buttons leave a phone's room name about 30px. The Prinny design keeps
  // Search, the voice call and More there; the menu holds the rest.
  const design = useDesign();
  // On the picture in Prinny, as everywhere else; before the name in Classic.
  const dmPresenceJSX = dmUserId && dmUserPresence && (
    <PresenceBadge presence={dmUserPresence.presence} status={dmUserPresence.status} size="300" />
  );
  const handleUserClick = useUserProfileClick(room.roomId);
  /** Makes a picture of one person the button to their card. */
  const profileButton = (userId: string | undefined, label: string) =>
    userId
      ? {
          as: 'button' as const,
          type: 'button' as const,
          style: { cursor: 'pointer' },
          'data-user-id': userId,
          'aria-label': label,
          onClick: handleUserClick,
        }
      : undefined;
  const shortHeader = design === Design.Prinny && screenSize === ScreenSize.Mobile && !callView;
  const moreRef = useRef<HTMLButtonElement>(null);
  const startCall = useCallStart(direct);
  const startPreferences = useCallStartPreferences();
  const canStartVideo =
    !room.isCallRoom() && rtcSupported && livekitSupported && hasCallPermission && !embed;
  const underMore = () => moreRef.current?.getBoundingClientRect();
  const headerActions = shortHeader
    ? [
        ...(!room.isCallRoom() && rtcSupported
          ? [
              {
                label: 'Start Video Call',
                icon: Icons.VideoCamera,
                onClick: () => startCall(room, startPreferences(true)),
                disabled: !canStartVideo,
              },
            ]
          : []),
        { label: 'Members', icon: Icons.User, onClick: () => setSearchOpen(true) },
        {
          label: 'Pinned Messages',
          icon: Icons.Pin,
          onClick: () => setPinMenuAnchor(underMore()),
        },
        {
          label: 'Bookmarks',
          icon: Icons.Bookmark,
          onClick: () => setBookmarkMenuAnchor(underMore()),
        },
      ]
    : undefined;

  const openSettings = useOpenRoomSettings();
  const parentSpace = useSpaceOptionally();
  const handleMemberToggle = () => {
    if (callView) {
      openSettings(room.roomId, parentSpace?.roomId, RoomSettingsPage.MembersPage);
      return;
    }
    setPeopleDrawer(!peopleDrawer);
  };

  return (
    <PageHeader
      // The redesigned call header is black in every theme, so it takes the dark
      // theme's colours: under a light theme its title and icons were black on black.
      className={classNames(
        ContainerColor({ variant: 'Surface' }),
        redesignedCall && [darkTheme, onDarkFontWeight],
      )}
      style={
        redesignedCall
          ? {
              background: '#000',
              opacity: callIdle ? 0 : 1,
              pointerEvents: callIdle ? 'none' : undefined,
              transition: 'opacity 0.3s ease',
            }
          : undefined
      }
      balance={screenSize === ScreenSize.Mobile}
    >
      <Box grow="Yes" gap="300">
        {screenSize === ScreenSize.Mobile && (
          <BackRouteHandler>
            {(onBack) => (
              <Box shrink="No" alignItems="Center">
                <IconButton fill="None" onClick={onBack} aria-label="Back">
                  <Icon src={Icons.ArrowLeft} />
                </IconButton>
              </Box>
            )}
          </BackRouteHandler>
        )}
        <Box grow="Yes" alignItems="Center" gap="300" style={{ minWidth: 0 }}>
          {redesignedCall && <Icon size="300" src={Icons.VolumeHigh} />}
          {!redesignedCall && (screenSize !== ScreenSize.Mobile || shortHeader) && (
            <AvatarPresence badge={design === Design.Prinny && dmPresenceJSX}>
              <Avatar size="300" className={css.HeaderAvatar} {...profileButton(dmUserId, name)}>
                <RoomAvatar
                  roomId={room.roomId}
                  colorId={dmUserId}
                  src={avatarUrl}
                  alt={name}
                  renderFallback={() =>
                    dmUserId && design === Design.Prinny ? (
                      <span>{nameInitials(name)}</span>
                    ) : (
                      <RoomIcon
                        size="200"
                        joinRule={room.getJoinRule()}
                        roomType={room.getType()}
                      />
                    )
                  }
                />
              </Avatar>
            </AvatarPresence>
          )}
          {/* Shrinks and clips instead of overflowing: on a phone the toolbar
              leaves this column ~30px, and the badge used to paint over the
              search button while the name collapsed to nothing. */}
          <Box direction="Column" style={{ minWidth: 0, overflow: 'hidden' }}>
            <Box alignItems="Center" gap="200">
              {design !== Design.Prinny && dmPresenceJSX}
              <Text as="h1" size={topic && !redesignedCall ? 'H5' : 'H3'} truncate>
                {name}
              </Text>
              {unencrypted &&
                (screenSize === ScreenSize.Mobile ? <UnencryptedIcon /> : <UnencryptedBadge />)}
              {redesignedCall && sharerName && (
                <>
                  <Text size="H3" priority="300">
                    •
                  </Text>
                  <Avatar size="200" radii="Pill" {...profileButton(sharerId, sharerName)}>
                    <UserAvatar
                      userId={sharerId}
                      src={sharerAvatarUrl}
                      alt={sharerName}
                      renderFallback={() => <Icon size="50" src={Icons.User} filled />}
                    />
                  </Avatar>
                  <Text size="H5" truncate>
                    <InlineUsername data-user-id={sharerId} onClick={handleUserClick}>
                      {sharerName}
                    </InlineUsername>
                    &apos;s Screen
                  </Text>
                </>
              )}
            </Box>
            {topic && !redesignedCall && (
              <UseStateProvider initial={false}>
                {(viewTopic, setViewTopic) => (
                  <>
                    <Overlay open={viewTopic} backdrop={<OverlayBackdrop />}>
                      <OverlayCenter>
                        <FocusTrap
                          focusTrapOptions={{
                            initialFocus: false,
                            clickOutsideDeactivates: true,
                            onDeactivate: () => setViewTopic(false),
                            escapeDeactivates: stopPropagation,
                          }}
                        >
                          <RoomTopicViewer
                            name={name}
                            topic={topic}
                            requestClose={() => setViewTopic(false)}
                            onTopicChange={canEditTopic ? handleTopicChange : undefined}
                          />
                        </FocusTrap>
                      </OverlayCenter>
                    </Overlay>
                    <Text
                      as="button"
                      type="button"
                      onClick={() => setViewTopic(true)}
                      className={css.HeaderTopic}
                      size="T200"
                      priority="300"
                      truncate
                    >
                      {topic}
                    </Text>
                  </>
                )}
              </UseStateProvider>
            )}
          </Box>
        </Box>

        <Box shrink="No">
          {/* Search is always reachable from the toolbar. On desktop the button
              opens the members drawer and focuses its unified people + message
              search; smaller screens have no drawer, so it toggles the search
              overlay instead. */}
          <TooltipProvider
            position="Bottom"
            offset={4}
            tooltip={
              <Tooltip>
                <Text>Search</Text>
              </Tooltip>
            }
          >
            {(triggerRef) => (
              <IconButton
                fill="None"
                ref={triggerRef}
                onClick={handleSearchClick}
                aria-label="Search"
                // Only a toggle on smaller screens, where it shows/hides the
                // search overlay. On desktop it is a plain action — it focuses
                // the drawer's search box — so it carries no pressed state; the
                // drawer's own button already reflects whether that is open.
                aria-pressed={
                  screenSize === ScreenSize.Desktop ? undefined : !callView && searchOpen
                }
              >
                <Icon
                  size="400"
                  src={Icons.Search}
                  filled={screenSize !== ScreenSize.Desktop && !callView && searchOpen}
                />
              </IconButton>
            )}
          </TooltipProvider>
          {/* Not on phones: the toolbar there leaves the room name ~30px. The
              gallery stays one tap away in More Options, and closes with its
              own button. */}
          {!callView && screenSize !== ScreenSize.Mobile && (
            <TooltipProvider
              position="Bottom"
              offset={4}
              tooltip={
                <Tooltip>
                  <Text>{galleryOpen ? 'Back to Conversation' : 'Media Gallery'}</Text>
                </Tooltip>
              }
            >
              {(triggerRef) => (
                <IconButton
                  fill="None"
                  ref={triggerRef}
                  onClick={handleGalleryClick}
                  aria-label={galleryOpen ? 'Back to conversation' : 'Media gallery'}
                  aria-pressed={galleryOpen}
                >
                  <Icon size="400" src={Icons.Photo} filled={galleryOpen} />
                </IconButton>
              )}
            </TooltipProvider>
          )}
          {/* Pins, bookmarks and a new call do not apply inside the redesigned call view. */}
          {!redesignedCall && (
            <>
              {/* Phones reach it from More Options, like the gallery. */}
              {!callView && screenSize !== ScreenSize.Mobile && <RoomThreadsButton room={room} />}
              {!shortHeader && (
                <TooltipProvider
                  position="Bottom"
                  offset={4}
                  tooltip={
                    <Tooltip>
                      <Text>Pinned Messages</Text>
                    </Tooltip>
                  }
                >
                  {(triggerRef) => (
                    <IconButton
                      fill="None"
                      style={{ position: 'relative' }}
                      onClick={handleOpenPinMenu}
                      ref={triggerRef}
                      aria-haspopup="dialog"
                      aria-expanded={!!pinMenuAnchor}
                      aria-pressed={!!pinMenuAnchor}
                      aria-label={
                        pinnedEvents.length > 0
                          ? `Pinned messages, ${pinnedEvents.length}`
                          : 'Pinned messages'
                      }
                    >
                      {pinnedEvents.length > 0 && (
                        <Badge
                          style={{
                            position: 'absolute',
                            left: toRem(3),
                            top: toRem(3),
                          }}
                          variant="Secondary"
                          size="400"
                          fill="Solid"
                          radii="Pill"
                        >
                          <Text as="span" size="L400">
                            {pinnedEvents.length}
                          </Text>
                        </Badge>
                      )}
                      <Icon size="400" src={Icons.Pin} filled={!!pinMenuAnchor} />
                    </IconButton>
                  )}
                </TooltipProvider>
              )}
              <PopOut
                anchor={pinMenuAnchor}
                position="Bottom"
                content={
                  <FocusTrap
                    focusTrapOptions={{
                      initialFocus: false,
                      returnFocusOnDeactivate: false,
                      onDeactivate: () => setPinMenuAnchor(undefined),
                      clickOutsideDeactivates: true,
                      isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
                      isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
                      escapeDeactivates: stopPropagation,
                    }}
                  >
                    <RoomPinMenu room={room} requestClose={() => setPinMenuAnchor(undefined)} />
                  </FocusTrap>
                }
              />
              {!shortHeader && (
                <TooltipProvider
                  position="Bottom"
                  offset={4}
                  tooltip={
                    <Tooltip>
                      <Text>Bookmarks</Text>
                    </Tooltip>
                  }
                >
                  {(triggerRef) => (
                    <IconButton
                      fill="None"
                      onClick={handleOpenBookmarkMenu}
                      ref={triggerRef}
                      aria-haspopup="dialog"
                      aria-expanded={!!bookmarkMenuAnchor}
                      aria-pressed={!!bookmarkMenuAnchor}
                      aria-label="Bookmarks"
                    >
                      <Icon size="400" src={Icons.Bookmark} filled={!!bookmarkMenuAnchor} />
                    </IconButton>
                  )}
                </TooltipProvider>
              )}
              <PopOut
                anchor={bookmarkMenuAnchor}
                position="Bottom"
                content={
                  <FocusTrap
                    focusTrapOptions={{
                      initialFocus: false,
                      returnFocusOnDeactivate: false,
                      onDeactivate: () => setBookmarkMenuAnchor(undefined),
                      clickOutsideDeactivates: true,
                      isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
                      isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
                      escapeDeactivates: stopPropagation,
                    }}
                  >
                    <RoomBookmarkMenu
                      room={room}
                      requestClose={() => setBookmarkMenuAnchor(undefined)}
                    />
                  </FocusTrap>
                }
              />
            </>
          )}
          {!redesignedCall && !room.isCallRoom() && rtcSupported && (
            <CallButton
              livekitSupported={livekitSupported}
              hasCallPermission={hasCallPermission}
              voiceOnly={shortHeader}
            />
          )}
          {redesignedCall && sharerName && (
            <Box alignItems="Center">
              {streamQuality && (
                <Badge variant="Primary" fill="Solid" radii="300" size="400">
                  <Text as="span" size="L400">
                    {streamQuality}
                  </Text>
                </Badge>
              )}
              <Badge variant="Critical" fill="Solid" radii="300" size="400">
                <Text as="span" size="L400">
                  LIVE
                </Text>
              </Badge>
            </Box>
          )}
          {redesignedCall && <CallChatToggleButton />}
          {screenSize === ScreenSize.Desktop && (
            <TooltipProvider
              position="Bottom"
              offset={4}
              tooltip={
                <Tooltip>
                  {callView ? (
                    <Text>Members</Text>
                  ) : (
                    <Text>{peopleDrawer ? 'Hide Members' : 'Show Members'}</Text>
                  )}
                </Tooltip>
              }
            >
              {(triggerRef) => (
                <IconButton
                  fill="None"
                  ref={triggerRef}
                  onClick={handleMemberToggle}
                  aria-label="Members"
                  aria-pressed={design === Design.Prinny ? peopleDrawer : undefined}
                >
                  <Icon size="400" src={Icons.User} />
                </IconButton>
              )}
            </TooltipProvider>
          )}

          <TooltipProvider
            position="Bottom"
            align="End"
            offset={4}
            tooltip={
              <Tooltip>
                <Text>More Options</Text>
              </Tooltip>
            }
          >
            {(triggerRef) => (
              <IconButton
                fill="None"
                onClick={handleOpenMenu}
                ref={(node: HTMLButtonElement | null) => {
                  moreRef.current = node;
                  triggerRef(node);
                }}
                aria-haspopup="menu"
                aria-expanded={!!menuAnchor}
                aria-pressed={!!menuAnchor}
                aria-label="More options"
              >
                <Icon size="400" src={Icons.VerticalDots} filled={!!menuAnchor} />
              </IconButton>
            )}
          </TooltipProvider>
          <PopOut
            anchor={menuAnchor}
            position="Bottom"
            align="End"
            content={
              <FocusTrap
                focusTrapOptions={{
                  initialFocus: false,
                  returnFocusOnDeactivate: false,
                  onDeactivate: () => setMenuAnchor(undefined),
                  clickOutsideDeactivates: true,
                  isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
                  isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
                  escapeDeactivates: stopPropagation,
                }}
              >
                <RoomMenu
                  room={room}
                  requestClose={() => setMenuAnchor(undefined)}
                  headerActions={headerActions}
                />
              </FocusTrap>
            }
          />
        </Box>
      </Box>
    </PageHeader>
  );
}
