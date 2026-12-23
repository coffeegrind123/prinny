import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Chip,
  Header,
  Icon,
  IconButton,
  Icons,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Scroll,
  Spinner,
  Text,
  color,
  config,
} from 'folds';
import { Dialog, DialogActions, DialogTitle } from '../../../components/dialog';
import { useAtomValue } from 'jotai';
import { RoomTopicEventContent } from 'matrix-js-sdk/lib/types';
import { FocusTrap } from '../../../components/focus-trap';
import { MatrixClient, MatrixError, Room } from 'matrix-js-sdk';
import {
  Page,
  PageContent,
  PageContentCenter,
  PageHeader,
  PageTitle,
  PageHero,
  PageHeroEmpty,
  PageHeroSection,
} from '../../../components/page';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { useInviteAvatarsAllowed } from '../../../hooks/useMediaPreview';
import { allInvitesAtom } from '../../../state/room-list/inviteList';
import { SequenceCard } from '../../../components/sequence-card';
import {
  bannedInRooms,
  getCommonRooms,
  getDirectRoomAvatarUrl,
  getMemberDisplayName,
  getRoomAvatarUrl,
  getStateEvent,
  isDirectInvite,
  isSpace,
  getRoomName,
} from '../../../utils/room';
import { nameInitials } from '../../../utils/common';
import { RoomAvatar } from '../../../components/room-avatar';
import {
  addRoomIdToMDirect,
  getMxIdLocalPart,
  guessDmRoomUserId,
  assertAllSucceeded,
  rateLimitedActions,
} from '../../../utils/matrix';
import { Time } from '../../../components/message';
import { useElementSizeObserver } from '../../../hooks/useElementSizeObserver';
import { onEnterOrSpace, stopPropagation } from '../../../utils/keyboard';
import { RoomTopicViewer } from '../../../components/room-topic-viewer';
import { AsyncStatus, useAsyncCallback } from '../../../hooks/useAsyncCallback';
import { useRoomNavigate } from '../../../hooks/useRoomNavigate';
import { ScreenSize, useScreenSizeContext } from '../../../hooks/useScreenSize';
import { BackRouteHandler } from '../../../components/BackRouteHandler';
import { useMediaAuthentication } from '../../../hooks/useMediaAuthentication';
import { StateEvent } from '../../../../types/matrix/room';
import { testBadWords } from '../../../plugins/bad-words';
import { allRoomsAtom } from '../../../state/room-list/roomList';
import { useIgnoredUsers } from '../../../hooks/useIgnoredUsers';
import { useReportSupport } from '../../../hooks/useReportSupport';
import { reportRoom } from '../../../utils/report';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';
import { errorMessage } from '../../../utils/errorMessage';
import { stripOptionalText } from '../../../utils/unsafeText';
import { usePolicyMatcher } from '../../../hooks/usePolicyLists';
import { PolicyMatcher } from '../../../utils/policyLists';
import { Design } from '../../../design/scope';
import { useDesign } from '../../../design/useDesign';

const COMPACT_CARD_WIDTH = 548;

type InviteData = {
  room: Room;
  roomId: string;
  roomName: string;
  roomAvatar?: string;
  roomTopic?: string;
  roomAlias?: string;

  senderId: string;
  senderName: string;
  inviteTs?: number;
  reason?: string;

  isSpace: boolean;
  isDirect: boolean;
  isEncrypted: boolean;
};

const makeInviteData = (mx: MatrixClient, room: Room, useAuthentication: boolean): InviteData => {
  const userId = mx.getSafeUserId();
  const direct = isDirectInvite(room, userId);

  const roomAvatar = direct
    ? getDirectRoomAvatarUrl(mx, room, 96, useAuthentication)
    : getRoomAvatarUrl(mx, room, 96, useAuthentication);
  const roomName = getRoomName(room) || room.getCanonicalAlias() || room.roomId;
  const roomTopic = stripOptionalText(
    getStateEvent(room, StateEvent.RoomTopic)?.getContent<RoomTopicEventContent>()?.topic ??
      undefined,
  );

  const member = room.getMember(userId);
  const memberEvent = member?.events.member;

  const content = memberEvent?.getContent();
  const senderId = memberEvent?.getSender();

  const senderName = senderId
    ? (getMemberDisplayName(room, senderId) ?? getMxIdLocalPart(senderId) ?? senderId)
    : undefined;
  const inviteTs = memberEvent?.getTs();
  const reason =
    content && 'reason' in content && typeof content.reason === 'string'
      ? content.reason
      : undefined;

  return {
    room,
    roomId: room.roomId,
    roomAvatar,
    roomName,
    roomTopic,
    roomAlias: room.getCanonicalAlias() ?? undefined,

    senderId: senderId ?? 'Unknown',
    senderName: senderName ?? 'Unknown',
    inviteTs,
    reason,

    isSpace: isSpace(room),
    isDirect: direct,
    isEncrypted: !!getStateEvent(room, StateEvent.RoomEncryption),
  };
};

const hasBadWords = (invite: InviteData): boolean =>
  testBadWords(invite.roomName) ||
  testBadWords(invite.roomTopic ?? '') ||
  testBadWords(invite.senderName) ||
  testBadWords(invite.senderId) ||
  testBadWords(invite.reason || '');

type NavigateHandler = (roomId: string, space: boolean) => void;

type InviteCardProps = {
  invite: InviteData;
  compact?: boolean;
  hour24Clock: boolean;
  dateFormatString: string;
  onNavigate: NavigateHandler;
  hideAvatar: boolean;
};

// Declining can't be undone (a private room needs a fresh invite), and the
// button sits right next to Accept, so ask first.
/**
 * A subscribed policy list bans the inviter, their server, or the room (by id or canonical
 * alias). Such an invite goes with the spam ones: behind the warning, not deleted, so a list
 * that is wrong about someone costs a click, not an invite.
 */
function policyBansInvite(
  mx: MatrixClient,
  matcher: PolicyMatcher | undefined,
  invite: InviteData,
): boolean {
  if (!matcher || matcher.empty) {
    return false;
  }
  if (invite.senderId && matcher.matchUser(invite.senderId)) {
    return true;
  }
  const alias = mx.getRoom(invite.roomId)?.getCanonicalAlias();
  return !!matcher.matchRoom(invite.roomId, alias ? [alias] : []);
}

function useDeclineConfirm(message: string, onConfirm: () => void) {
  const [open, setOpen] = useState(false);
  const dialog = open && (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: () => setOpen(false),
            clickOutsideDeactivates: true,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Dialog variant="Surface">
            <Header
              style={{
                padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
                borderBottomWidth: config.borderWidth.B300,
              }}
              variant="Surface"
              size="500"
            >
              <Box grow="Yes">
                <DialogTitle size="H4">Decline Invite</DialogTitle>
              </Box>
              <IconButton size="300" onClick={() => setOpen(false)} radii="300" aria-label="Close">
                <Icon src={Icons.Cross} />
              </IconButton>
            </Header>
            <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
              <Text priority="400">{message}</Text>
              <DialogActions onCancel={() => setOpen(false)}>
                <Button
                  variant="Critical"
                  onClick={() => {
                    setOpen(false);
                    onConfirm();
                  }}
                >
                  <Text size="B400">Decline</Text>
                </Button>
              </DialogActions>
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
  return { ask: () => setOpen(true), dialog };
}

const declineAllMessage = (count: number) =>
  count === 1
    ? 'Are you sure you want to decline this invite?'
    : `Are you sure you want to decline all ${count} invites?`;

function InviteCard({
  invite,
  compact,
  hour24Clock,
  dateFormatString,
  onNavigate,
  hideAvatar: hideAvatarProp,
}: InviteCardProps) {
  const mx = useMatrixClient();
  const userId = mx.getSafeUserId();
  // MSC4278 invite_avatars: off means no invite may make us fetch its picture,
  // the room's own or (for a DM) the inviter's.
  const inviteAvatarsAllowed = useInviteAvatarsAllowed();
  const hideAvatar = hideAvatarProp || !inviteAvatarsAllowed;

  const [viewTopic, setViewTopic] = useState(false);
  const closeTopic = () => setViewTopic(false);
  const openTopic = () => setViewTopic(true);

  const [joinState, join] = useAsyncCallback<void, MatrixError, []>(
    useCallback(async () => {
      const dmUserId = isDirectInvite(invite.room, userId)
        ? guessDmRoomUserId(invite.room, userId)
        : undefined;

      await mx.joinRoom(invite.roomId);
      if (dmUserId) {
        await addRoomIdToMDirect(mx, invite.roomId, dmUserId);
      }
      onNavigate(invite.roomId, invite.isSpace);
    }, [mx, invite, userId, onNavigate]),
  );
  const [leaveState, leave] = useAsyncCallback<Record<string, never>, MatrixError, []>(
    useCallback(() => mx.leave(invite.roomId), [mx, invite]),
  );

  const declineConfirm = useDeclineConfirm(
    `Are you sure you want to decline the invite to ${invite.roomName}?`,
    leave,
  );

  const joining =
    joinState.status === AsyncStatus.Loading || joinState.status === AsyncStatus.Success;
  const leaving =
    leaveState.status === AsyncStatus.Loading || leaveState.status === AsyncStatus.Success;

  const prinny = useDesign() === Design.Prinny;
  const senderJSX = (
    <Box direction="Column">
      <Box gap="200" alignItems="Baseline">
        <Box grow="Yes">
          <Text size="T200" priority="300">
            From: <b>{invite.senderId}</b>
          </Text>
        </Box>
        {typeof invite.inviteTs === 'number' && invite.inviteTs !== 0 && (
          <Box shrink="No">
            <Time
              size="T200"
              ts={invite.inviteTs}
              hour24Clock={hour24Clock}
              dateFormatString={dateFormatString}
              priority="300"
            />
          </Box>
        )}
      </Box>
      {invite.reason && (
        <Text size="T200" priority="300">
          Reason: {invite.reason}
        </Text>
      )}
    </Box>
  );

  return (
    <SequenceCard
      data-invite
      variant="SurfaceVariant"
      direction="Column"
      gap="300"
      style={{ padding: config.space.S400 }}
    >
      {(invite.isEncrypted || invite.isDirect || invite.isSpace) && (
        <Box gap="200" alignItems="Center">
          {invite.isEncrypted && (
            <Box shrink="No" alignItems="Center" justifyContent="Center">
              <Badge variant="Success" fill="Solid" size="400" radii="300">
                <Text size="L400">Encrypted</Text>
              </Badge>
            </Box>
          )}
          {invite.isDirect && (
            <Box shrink="No" alignItems="Center" justifyContent="Center">
              <Badge variant="Primary" fill="Solid" size="400" radii="300">
                <Text size="L400">Direct Message</Text>
              </Badge>
            </Box>
          )}
          {invite.isSpace && (
            <Box shrink="No" alignItems="Center" justifyContent="Center">
              <Badge variant="Secondary" fill="Soft" size="400" radii="300">
                <Text size="L400">Space</Text>
              </Badge>
            </Box>
          )}
        </Box>
      )}
      <Box gap="300">
        <Avatar size="300">
          <RoomAvatar
            roomId={invite.roomId}
            src={hideAvatar ? undefined : invite.roomAvatar}
            alt={invite.roomName}
            renderFallback={() => (
              <Text as="span" size="H6">
                {nameInitials(hideAvatar && invite.roomAvatar ? undefined : invite.roomName)}
              </Text>
            )}
          />
        </Avatar>
        <Box direction={compact ? 'Column' : 'Row'} grow="Yes" gap="200">
          <Box grow="Yes" direction="Column" gap="200">
            <Box direction="Column">
              <Text size="T300" truncate>
                <b>{invite.roomName}</b>
              </Text>
              {invite.roomTopic && (
                <Text
                  size="T200"
                  onClick={openTopic}
                  onKeyDown={onEnterOrSpace(openTopic)}
                  tabIndex={0}
                  truncate
                >
                  {invite.roomTopic}
                </Text>
              )}
              <Overlay open={viewTopic} backdrop={<OverlayBackdrop />}>
                <OverlayCenter>
                  <FocusTrap
                    focusTrapOptions={{
                      initialFocus: false,
                      clickOutsideDeactivates: true,
                      onDeactivate: closeTopic,
                      escapeDeactivates: stopPropagation,
                    }}
                  >
                    <RoomTopicViewer
                      name={invite.roomName}
                      topic={invite.roomTopic ?? ''}
                      requestClose={closeTopic}
                    />
                  </FocusTrap>
                </OverlayCenter>
              </Overlay>
              {prinny && senderJSX}
            </Box>
            {joinState.status === AsyncStatus.Error && (
              <Text size="T200" style={{ color: color.Critical.Main }}>
                {errorMessage(joinState.error)}
              </Text>
            )}
            {leaveState.status === AsyncStatus.Error && (
              <Text size="T200" style={{ color: color.Critical.Main }}>
                {errorMessage(leaveState.error)}
              </Text>
            )}
          </Box>
          <Box gap="200" shrink="No" alignItems="Center">
            <Button
              onClick={declineConfirm.ask}
              size="300"
              variant="Secondary"
              radii="300"
              fill="Soft"
              disabled={joining || leaving}
              before={leaving ? <Spinner variant="Secondary" size="100" /> : undefined}
            >
              <Text size="B300">Decline</Text>
            </Button>
            {declineConfirm.dialog}
            <Button
              onClick={join}
              size="300"
              variant={prinny ? 'Primary' : 'Success'}
              fill={prinny ? 'Solid' : 'Soft'}
              radii="300"
              outlined={!prinny}
              disabled={joining || leaving}
              before={
                joining ? (
                  <Spinner
                    variant={prinny ? 'Primary' : 'Success'}
                    fill={prinny ? 'Solid' : 'Soft'}
                    size="100"
                  />
                ) : undefined
              }
            >
              <Text size="B300">Accept</Text>
            </Button>
          </Box>
        </Box>
      </Box>
      {!prinny && senderJSX}
    </SequenceCard>
  );
}

enum InviteFilter {
  All,
  Known,
  Unknown,
  Spam,
}
type InviteFiltersProps = {
  filter: InviteFilter;
  onFilter: (filter: InviteFilter) => void;
  knownInvites: InviteData[];
  unknownInvites: InviteData[];
  spamInvites: InviteData[];
};
function InviteFilters({
  filter,
  onFilter,
  knownInvites,
  unknownInvites,
  spamInvites,
}: InviteFiltersProps) {
  const isAll = filter === InviteFilter.All;
  const isKnown = filter === InviteFilter.Known;
  const isUnknown = filter === InviteFilter.Unknown;
  const isSpam = filter === InviteFilter.Spam;
  const totalInvites = knownInvites.length + unknownInvites.length + spamInvites.length;

  return (
    <Box gap="200" wrap="Wrap" data-filters>
      <Chip
        variant={isAll ? 'Primary' : 'Surface'}
        aria-pressed={isAll}
        outlined={!isAll}
        onClick={() => onFilter(InviteFilter.All)}
        before={isAll && <Icon size="100" src={Icons.Check} />}
        after={
          totalInvites > 0 && (
            <Badge variant={isAll ? 'Primary' : 'Secondary'} fill="Solid" radii="Pill">
              <Text size="L400">{totalInvites}</Text>
            </Badge>
          )
        }
      >
        <Text size="T200">All</Text>
      </Chip>
      <Chip
        variant={isKnown ? 'Success' : 'Surface'}
        aria-pressed={isKnown}
        outlined={!isKnown}
        onClick={() => onFilter(InviteFilter.Known)}
        before={isKnown && <Icon size="100" src={Icons.Check} />}
        after={
          knownInvites.length > 0 && (
            <Badge variant={isKnown ? 'Success' : 'Secondary'} fill="Solid" radii="Pill">
              <Text size="L400">{knownInvites.length}</Text>
            </Badge>
          )
        }
      >
        <Text size="T200">Primary</Text>
      </Chip>
      <Chip
        variant={isUnknown ? 'Warning' : 'Surface'}
        aria-pressed={isUnknown}
        outlined={!isUnknown}
        onClick={() => onFilter(InviteFilter.Unknown)}
        before={isUnknown && <Icon size="100" src={Icons.Check} />}
        after={
          unknownInvites.length > 0 && (
            <Badge variant={isUnknown ? 'Warning' : 'Secondary'} fill="Solid" radii="Pill">
              <Text size="L400">{unknownInvites.length}</Text>
            </Badge>
          )
        }
      >
        <Text size="T200">Public</Text>
      </Chip>
      <Chip
        variant={isSpam ? 'Critical' : 'Surface'}
        aria-pressed={isSpam}
        outlined={!isSpam}
        onClick={() => onFilter(InviteFilter.Spam)}
        before={isSpam && <Icon size="100" src={Icons.Check} />}
        after={
          spamInvites.length > 0 && (
            <Badge variant={isSpam ? 'Critical' : 'Secondary'} fill="Solid" radii="Pill">
              <Text size="L400">{spamInvites.length}</Text>
            </Badge>
          )
        }
      >
        <Text size="T200">Spam</Text>
      </Chip>
    </Box>
  );
}

type KnownInvitesProps = {
  invites: InviteData[];
  titled: boolean;
  handleNavigate: NavigateHandler;
  compact: boolean;
  hour24Clock: boolean;
  dateFormatString: string;
};
function KnownInvites({
  invites,
  titled,
  handleNavigate,
  compact,
  hour24Clock,
  dateFormatString,
}: KnownInvitesProps) {
  return (
    <Box direction="Column" gap="200">
      {titled && (
        <Text as="h2" size="H4">
          Primary
        </Text>
      )}
      {invites.length > 0 ? (
        <Box direction="Column" gap="100">
          {invites.map((invite) => (
            <InviteCard
              key={invite.roomId}
              invite={invite}
              compact={compact}
              hour24Clock={hour24Clock}
              dateFormatString={dateFormatString}
              onNavigate={handleNavigate}
              hideAvatar={false}
            />
          ))}
        </Box>
      ) : (
        <PageHeroEmpty>
          <PageHeroSection>
            <PageHero
              icon={<Icon size="600" src={Icons.Mail} />}
              title="No Invites"
              subTitle="When someone you share a room with sends you an invite, it’ll show up here."
            />
          </PageHeroSection>
        </PageHeroEmpty>
      )}
    </Box>
  );
}

type UnknownInvitesProps = {
  invites: InviteData[];
  handleNavigate: NavigateHandler;
  compact: boolean;
  hour24Clock: boolean;
  dateFormatString: string;
};
function UnknownInvites({
  invites,
  handleNavigate,
  compact,
  hour24Clock,
  dateFormatString,
}: UnknownInvitesProps) {
  const mx = useMatrixClient();

  const [declineAllStatus, declineAll] = useAsyncCallback(
    useCallback(async () => {
      const roomIds = invites.map((invite) => invite.roomId);

      assertAllSucceeded(await rateLimitedActions(roomIds, (roomId) => mx.leave(roomId)));
    }, [mx, invites]),
  );

  const declining = declineAllStatus.status === AsyncStatus.Loading;
  const declineConfirm = useDeclineConfirm(declineAllMessage(invites.length), declineAll);

  return (
    <Box direction="Column" gap="200">
      <Box gap="200" justifyContent="SpaceBetween" alignItems="Center">
        <Text as="h2" size="H4">
          Public
        </Text>
        <Box>
          {invites.length > 0 && (
            <Chip
              variant="SurfaceVariant"
              onClick={declineConfirm.ask}
              before={declining && <Spinner size="50" variant="Secondary" fill="Soft" />}
              disabled={declining}
              radii="Pill"
            >
              <Text size="T200">Decline All</Text>
            </Chip>
          )}
          {declineConfirm.dialog}
          {declineAllStatus.status === AsyncStatus.Error && (
            <Text size="T200" style={{ color: color.Critical.Main }}>
              Not every invite could be declined:{' '}
              {errorMessage(
                declineAllStatus.status === AsyncStatus.Error ? declineAllStatus.error : undefined,
              )}
            </Text>
          )}
        </Box>
      </Box>
      {invites.length > 0 ? (
        <Box direction="Column" gap="100">
          {invites.map((invite) => (
            <InviteCard
              key={invite.roomId}
              invite={invite}
              compact={compact}
              hour24Clock={hour24Clock}
              dateFormatString={dateFormatString}
              onNavigate={handleNavigate}
              hideAvatar
            />
          ))}
        </Box>
      ) : (
        <PageHeroEmpty>
          <PageHeroSection>
            <PageHero
              icon={<Icon size="600" src={Icons.Info} />}
              title="No Invites"
              subTitle="Invites from people outside your rooms will appear here."
            />
          </PageHeroSection>
        </PageHeroEmpty>
      )}
    </Box>
  );
}

type SpamInvitesProps = {
  invites: InviteData[];
  handleNavigate: NavigateHandler;
  compact: boolean;
  hour24Clock: boolean;
  dateFormatString: string;
};
function SpamInvites({
  invites,
  handleNavigate,
  compact,
  hour24Clock,
  dateFormatString,
}: SpamInvitesProps) {
  const mx = useMatrixClient();
  const [showInvites, setShowInvites] = useState(false);

  const roomReportApi = useReportSupport().room;
  const reportRoomSupported = roomReportApi !== undefined;

  const [declineAllStatus, declineAll] = useAsyncCallback(
    useCallback(async () => {
      const roomIds = invites.map((invite) => invite.roomId);

      assertAllSucceeded(await rateLimitedActions(roomIds, (roomId) => mx.leave(roomId)));
    }, [mx, invites]),
  );

  const [reportAllStatus, reportAll] = useAsyncCallback(
    useCallback(async () => {
      if (!roomReportApi) return;
      const roomIds = invites.map((invite) => invite.roomId);

      assertAllSucceeded(
        await rateLimitedActions(roomIds, (roomId) =>
          reportRoom(mx, roomReportApi, roomId, 'Spam Invite'),
        ),
      );
    }, [mx, invites, roomReportApi]),
  );

  const ignoredUsers = useIgnoredUsers();
  const unignoredUsers = Array.from(new Set(invites.map((invite) => invite.senderId))).filter(
    (user) => !ignoredUsers.includes(user),
  );
  const [blockAllStatus, blockAll] = useAsyncCallback(
    useCallback(
      () => mx.setIgnoredUsers([...ignoredUsers, ...unignoredUsers]),
      [mx, ignoredUsers, unignoredUsers],
    ),
  );

  const declining = declineAllStatus.status === AsyncStatus.Loading;
  const declineConfirm = useDeclineConfirm(declineAllMessage(invites.length), declineAll);
  const reporting = reportAllStatus.status === AsyncStatus.Loading;
  const blocking = blockAllStatus.status === AsyncStatus.Loading;
  const loading = blocking || reporting || declining;

  return (
    <Box direction="Column" gap="200">
      <Text as="h2" size="H4">
        Spam
      </Text>
      {invites.length > 0 ? (
        <Box direction="Column" gap="100">
          <SequenceCard
            variant="SurfaceVariant"
            direction="Column"
            gap="300"
            style={{ padding: `${config.space.S400} ${config.space.S400} 0` }}
          >
            <PageHeroSection>
              <PageHero
                icon={<Icon size="600" src={Icons.Warning} />}
                title={`${invites.length} Spam Invites`}
                subTitle="Some of the following invites may contain harmful content or have been sent by banned users."
              >
                <Box direction="Row" gap="200" justifyContent="Center" wrap="Wrap">
                  <Button
                    size="300"
                    variant="Critical"
                    fill="Solid"
                    radii="300"
                    onClick={declineConfirm.ask}
                    before={declining && <Spinner size="100" variant="Critical" fill="Solid" />}
                    disabled={loading}
                  >
                    <Text size="B300" truncate>
                      Decline All
                    </Text>
                  </Button>
                  {declineConfirm.dialog}
                  {(declineAllStatus.status === AsyncStatus.Error ||
                    reportAllStatus.status === AsyncStatus.Error) && (
                    <Text size="T200" style={{ color: color.Critical.Main }}>
                      Not every invite could be handled:{' '}
                      {errorMessage(
                        declineAllStatus.status === AsyncStatus.Error
                          ? declineAllStatus.error
                          : reportAllStatus.status === AsyncStatus.Error
                            ? reportAllStatus.error
                            : undefined,
                      )}
                    </Text>
                  )}
                  {reportRoomSupported && reportAllStatus.status !== AsyncStatus.Success && (
                    <Button
                      size="300"
                      variant="Secondary"
                      fill="Solid"
                      radii="300"
                      onClick={reportAll}
                      before={reporting && <Spinner size="100" variant="Secondary" fill="Solid" />}
                      disabled={loading}
                    >
                      <Text size="B300" truncate>
                        Report All
                      </Text>
                    </Button>
                  )}
                  {unignoredUsers.length > 0 && (
                    <Button
                      size="300"
                      variant="Secondary"
                      fill="Solid"
                      radii="300"
                      disabled={loading}
                      onClick={blockAll}
                      before={blocking && <Spinner size="100" variant="Secondary" fill="Solid" />}
                    >
                      <Text size="B300" truncate>
                        Block All
                      </Text>
                    </Button>
                  )}
                </Box>

                <span data-spacing-node />

                <Button
                  size="300"
                  variant="Secondary"
                  fill="Soft"
                  radii="Pill"
                  before={
                    <Icon size="100" src={showInvites ? Icons.ChevronTop : Icons.ChevronBottom} />
                  }
                  onClick={() => setShowInvites(!showInvites)}
                >
                  <Text size="B300">{showInvites ? 'Hide All' : 'View All'}</Text>
                </Button>
              </PageHero>
            </PageHeroSection>
          </SequenceCard>
          {showInvites &&
            invites.map((invite) => (
              <InviteCard
                key={invite.roomId}
                invite={invite}
                compact={compact}
                hour24Clock={hour24Clock}
                dateFormatString={dateFormatString}
                onNavigate={handleNavigate}
                hideAvatar
              />
            ))}
        </Box>
      ) : (
        <PageHeroEmpty>
          <PageHeroSection>
            <PageHero
              icon={<Icon size="600" src={Icons.Warning} />}
              title="No Spam Invites"
              subTitle="Invites detected as spam appear here."
            />
          </PageHeroSection>
        </PageHeroEmpty>
      )}
    </Box>
  );
}

/**
 * The invites list itself, with no page chrome around it.
 *
 * Split out so the combined inbox can show invites above the notification list
 * without nesting a second scroll container inside the first — the
 * notification list is virtualised against its own scroll element, and a
 * scroller inside a scroller breaks that measurement.
 */
type InvitesContentProps = {
  /**
   * Show the category chips. The combined inbox turns them off: it exists to
   * show everything at once, and a second "Filter" row directly above the
   * notification list's own would be two controls of the same name doing
   * different things. Filtering stays on the dedicated Invites page.
   */
  showFilters?: boolean;
};
export function InvitesContent({ showFilters = true }: InvitesContentProps) {
  const design = useDesign();
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const { navigateRoom, navigateSpace } = useRoomNavigate();
  const allRooms = useAtomValue(allRoomsAtom);
  const allInviteIds = useAtomValue(allInvitesAtom);

  // "All" is the default. Opening Invites on a single category meant an invite
  // sorted into either of the other two was not merely deprioritised, it was
  // invisible — and which category an invite lands in is decided by heuristics
  // (shared rooms, bad words, whether the sender is banned somewhere) that this
  // page never asked the user to agree with. Landing on everything makes those
  // heuristics a way to *sort* the list rather than a way to hide most of it.
  const [filter, setFilter] = useState(InviteFilter.All);

  const invitesData = allInviteIds
    .map((inviteId) => mx.getRoom(inviteId))
    .filter((inviteRoom) => !!inviteRoom)
    .map((inviteRoom) => makeInviteData(mx, inviteRoom, useAuthentication));

  const policyMatcher = usePolicyMatcher();

  const [knownInvites, unknownInvites, spamInvites] = useMemo(() => {
    const known: InviteData[] = [];
    const unknown: InviteData[] = [];
    const spam: InviteData[] = [];
    invitesData.forEach((invite) => {
      if (
        hasBadWords(invite) ||
        bannedInRooms(mx, allRooms, invite.senderId) ||
        policyBansInvite(mx, policyMatcher, invite)
      ) {
        spam.push(invite);
        return;
      }

      if (getCommonRooms(mx, allRooms, invite.senderId).length === 0) {
        unknown.push(invite);
        return;
      }

      known.push(invite);
    });

    return [known, unknown, spam];
  }, [mx, allRooms, invitesData, policyMatcher]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(document.body.clientWidth <= COMPACT_CARD_WIDTH);
  useElementSizeObserver(
    useCallback(() => containerRef.current, []),
    useCallback((width) => setCompact(width <= COMPACT_CARD_WIDTH), []),
  );

  const [hour24Clock] = useSetting(settingsAtom, 'hour24Clock');
  const [dateFormatString] = useSetting(settingsAtom, 'dateFormatString');

  const handleNavigate = (roomId: string, space: boolean) => {
    if (space) {
      navigateSpace(roomId);
      return;
    }
    navigateRoom(roomId);
  };

  /**
   * "All" stacks the three sections rather than merging them into one list.
   *
   * Merging would have to drop what makes each section safe to read. Spam sits
   * behind a warning and a reveal, Public carries its own Decline All, and
   * Primary is the trusted one — a flat list either loses those or, worse,
   * seats a spam invite next to an invite from someone you share rooms with and
   * presents them identically. Keeping the sections means "All" adds the
   * missing invites without taking away the context that says what they are.
   *
   * An empty section is skipped here, because three stacked "No Invites" heroes
   * is not a view of anything. When all three are empty the page still has to
   * say so, so one empty state stands in for them.
   */
  const totalInvites = knownInvites.length + unknownInvites.length + spamInvites.length;
  const showingAll = filter === InviteFilter.All;
  const showKnown = showingAll ? knownInvites.length > 0 : filter === InviteFilter.Known;
  const showUnknown = showingAll ? unknownInvites.length > 0 : filter === InviteFilter.Unknown;
  const showSpam = showingAll ? spamInvites.length > 0 : filter === InviteFilter.Spam;

  return (
    <Box ref={containerRef} direction="Column" gap="600">
      {showFilters && (
        <Box direction="Column" gap="100">
          <span data-spacing-node />
          <Text size="L400" data-quiet-label>
            Filter
          </Text>
          <InviteFilters
            filter={filter}
            onFilter={setFilter}
            knownInvites={knownInvites}
            unknownInvites={unknownInvites}
            spamInvites={spamInvites}
          />
        </Box>
      )}
      {showKnown && (
        <KnownInvites
          invites={knownInvites}
          // Alone on the page it would only repeat the page's own title.
          titled={design !== Design.Prinny || showUnknown || showSpam}
          compact={compact}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
          handleNavigate={handleNavigate}
        />
      )}

      {showUnknown && (
        <UnknownInvites
          invites={unknownInvites}
          compact={compact}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
          handleNavigate={handleNavigate}
        />
      )}

      {showSpam && (
        <SpamInvites
          invites={spamInvites}
          compact={compact}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
          handleNavigate={handleNavigate}
        />
      )}

      {showingAll && totalInvites === 0 && (
        <PageHeroEmpty>
          <PageHeroSection>
            <PageHero
              icon={<Icon size="600" src={Icons.Mail} />}
              title="No Invites"
              subTitle="Invites to rooms and spaces will show up here."
            />
          </PageHeroSection>
        </PageHeroEmpty>
      )}
    </Box>
  );
}

export function Invites() {
  const screenSize = useScreenSizeContext();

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
            {screenSize !== ScreenSize.Mobile && <Icon size="400" src={Icons.Mail} />}
            <PageTitle>Invites</PageTitle>
          </Box>
          <Box grow="Yes" basis="No" />
        </Box>
      </PageHeader>
      <Box grow="Yes">
        <Scroll hideTrack visibility="Hover">
          <PageContent>
            <PageContentCenter>
              <InvitesContent />
            </PageContentCenter>
          </PageContent>
        </Scroll>
      </Box>
    </Page>
  );
}
