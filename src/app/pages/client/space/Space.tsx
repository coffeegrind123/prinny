import { MouseEventHandler, forwardRef, useCallback, useMemo, useRef, useState } from 'react';
import { useAtom, useAtomValue } from 'jotai';
import {
  Avatar,
  Box,
  Button,
  Icon,
  IconButton,
  Icons,
  Line,
  PopOut,
  RectCords,
  Spinner,
  Text,
  color,
  config,
  toRem,
} from 'folds';
import { Menu, MenuItem } from '../../../components/menu';
import { useVirtualizer } from '@tanstack/react-virtual';
import { JoinRule, Room } from 'matrix-js-sdk';
import { RoomJoinRulesEventContent } from 'matrix-js-sdk/lib/types';
import { FocusTrap } from '../../../components/focus-trap';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { mDirectAtom } from '../../../state/mDirectList';
import {
  NavCategory,
  NavCategoryHeader,
  NavItem,
  NavItemContent,
  NavLink,
} from '../../../components/nav';
import { getSpaceLobbyPath, getSpaceRoomPath, getSpaceSearchPath } from '../../pathUtils';
import {
  getCanonicalAliasOrRoomId,
  isRoomAlias,
  rateLimitedActions,
  warnFailures,
} from '../../../utils/matrix';
import { useSelectedRoom } from '../../../hooks/router/useSelectedRoom';
import {
  useSpaceLobbySelected,
  useSpaceSearchSelected,
} from '../../../hooks/router/useSelectedSpace';
import { useSpace } from '../../../hooks/useSpace';
import { VirtualTile } from '../../../components/virtualizer';
import {
  RoomDropPosition,
  RoomNavCategoryButton,
  SortableRoomNavItem,
} from '../../../features/room-nav';
import { makeNavCategoryId } from '../../../state/closedNavCategories';
import { roomToUnreadAtom } from '../../../state/room/roomToUnread';
import { useRoomListRevision } from '../../../hooks/useRoomListRevision';
import { useCategoryHandler } from '../../../hooks/useCategoryHandler';
import { useNavToActivePathMapper } from '../../../hooks/useNavToActivePathMapper';
import { useRoomName } from '../../../hooks/useRoomMeta';
import { useSpaceJoinedHierarchy } from '../../../hooks/useSpaceHierarchy';
import { useRegisterNavRoomOrder } from '../../../state/hooks/navRoomOrder';
import {
  useRoomOrderContent,
  useReorderRoom,
  useRoomSortMode,
  getRoomSortMode,
  setRoomSortMode,
} from '../../../hooks/useRoomOrder';
import { RoomSortMode } from '../../../../types/matrix/accountData';
import { allRoomsAtom } from '../../../state/room-list/roomList';
import { PageNav, PageNavContent, PageNavHeader, PageNavTitle } from '../../../components/page';
import { usePowerLevels, useRoomsPowerLevels } from '../../../hooks/usePowerLevels';
import { useRecursiveChildScopeFactory, useSpaceChildren } from '../../../state/hooks/roomList';
import { roomToParentsAtom } from '../../../state/room/roomToParents';
import { useRoomToSection } from '../../../hooks/useRoomSections';
import {
  PlainListDropTarget,
  RoomSectionsNav,
  SectionsHeaderMenuItems,
} from '../../../features/room-sections';
import { useScrollMargin } from '../../../hooks/useScrollMargin';
import { markAsRead } from '../../../utils/notifications';
import { useRoomsUnread, useRoomToUnreadWhen } from '../../../state/hooks/unread';
import { UseStateProvider } from '../../../components/UseStateProvider';
import { LeaveSpacePrompt } from '../../../components/leave-space-prompt';
import { copyToClipboard } from '../../../utils/dom';
import { useClosedNavCategoriesAtom } from '../../../state/hooks/closedNavCategories';
import { useStateEvent } from '../../../hooks/useStateEvent';
import { Membership, SpaceAutoJoinContent, StateEvent } from '../../../../types/matrix/room';
import { stopPropagation } from '../../../utils/keyboard';
import { getMatrixToRoom } from '../../../plugins/matrix-to';
import { getViaServers } from '../../../plugins/via-servers';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';
import {
  getRoomNotificationMode,
  useRoomsNotificationPreferencesContext,
} from '../../../hooks/useRoomsNotificationPreferences';
import { SpaceNotificationModeSwitcher } from '../../../components/SpaceNotificationSwitcher';
import { useOpenSpaceSettings } from '../../../state/hooks/spaceSettings';
import { useRoomNavigate } from '../../../hooks/useRoomNavigate';
import { getRoomCreatorsForRoomId, useRoomCreators } from '../../../hooks/useRoomCreators';
import { getRoomPermissionsAPI, useRoomPermissions } from '../../../hooks/useRoomPermissions';
import { ContainerColor } from '../../../styles/ContainerColor.css';
import { AsyncStatus, useAsyncCallback } from '../../../hooks/useAsyncCallback';
import { BreakWord } from '../../../styles/Text.css';
import { InviteUserPrompt } from '../../../components/invite-user-prompt';
import { useCallEmbed } from '../../../hooks/useCallEmbed';
import { ASCIILexicalTable, orderKeys } from '../../../utils/ASCIILexicalTable';
import { errorMessage } from '../../../utils/errorMessage';
import { setSpaceAutoJoin, useAutoJoinPrefs } from '../../../state/autoJoin';
import { autoJoinsSpace } from '../../../utils/spaceAutoJoin';
import { stripOptionalText } from '../../../utils/unsafeText';
import { SpaceReceiptsMenuItem } from '../../../components/SpaceReceiptsMenuItem';
import { usePrivateReceipt } from '../../../hooks/usePrivateReceipt';

type SpaceMenuProps = {
  room: Room;
  requestClose: () => void;
};
const SpaceMenu = forwardRef<HTMLDivElement, SpaceMenuProps>(({ room, requestClose }, ref) => {
  const mx = useMatrixClient();
  const isPrivateReceipt = usePrivateReceipt();
  const [developerTools] = useSetting(settingsAtom, 'developerTools');
  const roomToParents = useAtomValue(roomToParentsAtom);
  const powerLevels = usePowerLevels(room);
  const creators = useRoomCreators(room);
  const sortMode = useRoomSortMode(room.roomId);

  const handleSortChange = (mode: RoomSortMode) => {
    setRoomSortMode(mx, room.roomId, mode).catch(() => undefined);
    requestClose();
  };

  const autoJoinPrefs = useAutoJoinPrefs();
  const autoJoinEvent = useStateEvent(room, StateEvent.SpaceAutoJoin);
  const spaceRequestsAutoJoin =
    autoJoinEvent?.getContent<SpaceAutoJoinContent>().auto_join === true;
  const autoJoinChoice = autoJoinPrefs.spaces[room.roomId];
  const autoJoinByDefault = autoJoinsSpace(
    { ...autoJoinPrefs, spaces: {} },
    room.roomId,
    spaceRequestsAutoJoin,
  );

  const handleAutoJoinChange = (choice: boolean | undefined) => {
    setSpaceAutoJoin(mx, room.roomId, choice, autoJoinPrefs.mode).catch((e) => {
      console.warn('[auto-join] could not save the choice for', room.roomId, e);
    });
    requestClose();
  };

  const permissions = useRoomPermissions(creators, powerLevels);
  const canInvite = permissions.action('invite', mx.getSafeUserId());
  const openSpaceSettings = useOpenSpaceSettings();
  const { navigateRoom } = useRoomNavigate();

  const [invitePrompt, setInvitePrompt] = useState(false);

  const notificationPreferences = useRoomsNotificationPreferencesContext();
  const allChild = useSpaceChildren(
    allRoomsAtom,
    room.roomId,
    useRecursiveChildScopeFactory(mx, roomToParents),
  );
  const unread = useRoomsUnread(allChild, roomToUnreadAtom);

  const handleMarkAsRead = () => {
    allChild.forEach((childRoomId) => markAsRead(mx, childRoomId, isPrivateReceipt(childRoomId)));
    requestClose();
  };

  const handleCopyLink = () => {
    const roomIdOrAlias = getCanonicalAliasOrRoomId(mx, room.roomId);
    const viaServers = isRoomAlias(roomIdOrAlias) ? undefined : getViaServers(room);
    copyToClipboard(getMatrixToRoom(roomIdOrAlias, viaServers));
    requestClose();
  };

  const handleInvite = () => {
    setInvitePrompt(true);
  };

  const handleRoomSettings = () => {
    openSpaceSettings(room.roomId);
    requestClose();
  };

  const handleOpenTimeline = () => {
    navigateRoom(room.roomId);
    requestClose();
  };

  return (
    <Menu ref={ref} style={{ maxWidth: toRem(160), width: '100vw' }}>
      <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
        {invitePrompt && room && (
          <InviteUserPrompt
            room={room}
            requestClose={() => {
              setInvitePrompt(false);
              requestClose();
            }}
          />
        )}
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
        <SpaceNotificationModeSwitcher roomIds={allChild} preferences={notificationPreferences}>
          {(handleOpen, opened, changing) => (
            <MenuItem
              size="300"
              after={
                changing ? (
                  <Spinner size="100" variant="Secondary" />
                ) : (
                  <Icon size="100" src={Icons.Bell} />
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
        </SpaceNotificationModeSwitcher>
        <SpaceReceiptsMenuItem space={room} />
        <SectionsHeaderMenuItems spaceKey={room.roomId} requestClose={requestClose} />
      </Box>
      <Line variant="Surface" size="300" />
      <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
        <Text size="L400">Sort by</Text>
        <MenuItem
          onClick={() => handleSortChange('default')}
          size="300"
          after={
            <Icon
              size="100"
              src={Icons.Check}
              style={{ visibility: sortMode === 'default' ? 'visible' : 'hidden' }}
            />
          }
          radii="300"
        >
          <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
            Default
          </Text>
        </MenuItem>
        <MenuItem
          onClick={() => handleSortChange('custom')}
          size="300"
          after={
            <Icon
              size="100"
              src={Icons.Check}
              style={{ visibility: sortMode === 'custom' ? 'visible' : 'hidden' }}
            />
          }
          radii="300"
        >
          <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
            Custom
          </Text>
        </MenuItem>
      </Box>
      <Line variant="Surface" size="300" />
      <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
        <Text size="L400">Auto-join rooms</Text>
        {(
          [
            [undefined, `Default (${autoJoinByDefault ? 'on' : 'off'})`],
            [true, 'Always'],
            [false, 'Never'],
          ] as const
        ).map(([choice, label]) => (
          <MenuItem
            key={label}
            onClick={() => handleAutoJoinChange(choice)}
            size="300"
            after={
              <Icon
                size="100"
                src={Icons.Check}
                style={{ visibility: autoJoinChoice === choice ? 'visible' : 'hidden' }}
              />
            }
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              {label}
            </Text>
          </MenuItem>
        ))}
      </Box>
      <Line variant="Surface" size="300" />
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
          onClick={handleRoomSettings}
          size="300"
          after={<Icon size="100" src={Icons.Setting} />}
          radii="300"
        >
          <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
            Space Settings
          </Text>
        </MenuItem>
        {developerTools && (
          <MenuItem
            onClick={handleOpenTimeline}
            size="300"
            after={<Icon size="100" src={Icons.Terminal} />}
            radii="300"
          >
            <Text style={{ flexGrow: 1 }} as="span" size="T300" truncate>
              Event Timeline
            </Text>
          </MenuItem>
        )}
      </Box>
      <Line variant="Surface" size="300" />
      <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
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
                  Leave Space
                </Text>
              </MenuItem>
              {promptLeave && (
                <LeaveSpacePrompt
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
});

function SpaceHeader() {
  const space = useSpace();
  const spaceName = useRoomName(space);
  const [menuAnchor, setMenuAnchor] = useState<RectCords>();

  const joinRules = useStateEvent(
    space,
    StateEvent.RoomJoinRules,
  )?.getContent<RoomJoinRulesEventContent>();

  const handleOpenMenu: MouseEventHandler<HTMLButtonElement> = (evt) => {
    const cords = evt.currentTarget.getBoundingClientRect();
    setMenuAnchor((currentState) => {
      if (currentState) return undefined;
      return cords;
    });
  };

  return (
    <>
      <PageNavHeader>
        <Box alignItems="Center" grow="Yes" gap="300">
          <Box grow="Yes" alignItems="Center" gap="100">
            <PageNavTitle>{spaceName}</PageNavTitle>
            {joinRules?.join_rule !== JoinRule.Public && <Icon src={Icons.Lock} size="50" />}
          </Box>
          <Box shrink="No">
            <IconButton
              aria-haspopup="menu"
              aria-expanded={!!menuAnchor}
              aria-pressed={!!menuAnchor}
              variant="Background"
              onClick={handleOpenMenu}
              aria-label="More Options"
            >
              <Icon src={Icons.VerticalDots} size="200" />
            </IconButton>
          </Box>
        </Box>
      </PageNavHeader>
      {menuAnchor && (
        <PopOut
          anchor={menuAnchor}
          position="Bottom"
          align="End"
          offset={6}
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
              <SpaceMenu room={space} requestClose={() => setMenuAnchor(undefined)} />
            </FocusTrap>
          }
        />
      )}
    </>
  );
}

type SpaceTombstoneProps = { roomId: string; replacementRoomId: string };
export function SpaceTombstone({ roomId, replacementRoomId }: SpaceTombstoneProps) {
  const mx = useMatrixClient();
  const { navigateSpace } = useRoomNavigate();

  const [joinState, handleJoin] = useAsyncCallback(
    useCallback(() => {
      const currentRoom = mx.getRoom(roomId);
      const via = currentRoom ? getViaServers(currentRoom) : [];
      return mx.joinRoom(replacementRoomId, {
        viaServers: via,
      });
    }, [mx, roomId, replacementRoomId]),
  );
  const replacementRoom = mx.getRoom(replacementRoomId);

  const handleOpen = () => {
    if (replacementRoom) navigateSpace(replacementRoom.roomId);
    if (joinState.status === AsyncStatus.Success) navigateSpace(joinState.data.roomId);
  };

  return (
    <Box
      style={{
        padding: config.space.S200,
        borderRadius: config.radii.R400,
        borderWidth: config.borderWidth.B300,
      }}
      className={ContainerColor({ variant: 'Surface' })}
      direction="Column"
      gap="300"
    >
      <Box direction="Column" grow="Yes" gap="100">
        <Text size="L400">Space Upgraded</Text>
        <Text size="T200">This space has been replaced and is no longer active.</Text>
        {joinState.status === AsyncStatus.Error && (
          <Text className={BreakWord} style={{ color: color.Critical.Main }} size="T200">
            {errorMessage(joinState.error, 'Failed to join replacement space!')}
          </Text>
        )}
      </Box>
      <Box direction="Column" shrink="No">
        {replacementRoom?.getMyMembership() === Membership.Join ||
        joinState.status === AsyncStatus.Success ? (
          <Button onClick={handleOpen} size="300" variant="Success" fill="Solid" radii="300">
            <Text size="B300">Open New Space</Text>
          </Button>
        ) : (
          <Button
            onClick={handleJoin}
            size="300"
            variant="Primary"
            fill="Solid"
            radii="300"
            before={
              joinState.status === AsyncStatus.Loading && (
                <Spinner size="100" variant="Primary" fill="Solid" />
              )
            }
            disabled={joinState.status === AsyncStatus.Loading}
          >
            <Text size="B300">Join New Space</Text>
          </Button>
        )}
      </Box>
    </Box>
  );
}

export function Space() {
  const mx = useMatrixClient();
  const space = useSpace();
  useNavToActivePathMapper(space.roomId);
  const spaceIdOrAlias = getCanonicalAliasOrRoomId(mx, space.roomId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const mDirects = useAtomValue(mDirectAtom);
  const allRooms = useAtomValue(allRoomsAtom);
  const allJoinedRooms = useMemo(() => new Set(allRooms), [allRooms]);
  const notificationPreferences = useRoomsNotificationPreferencesContext();
  const lex = useMemo(() => new ASCIILexicalTable(' '.charCodeAt(0), '~'.charCodeAt(0), 6), []);

  const tombstoneEvent = useStateEvent(space, StateEvent.RoomTombstone);
  const selectedRoomId = useSelectedRoom();
  const lobbySelected = useSpaceLobbySelected(spaceIdOrAlias);
  const searchSelected = useSpaceSearchSelected(spaceIdOrAlias);
  const callEmbed = useCallEmbed();

  const [closedCategories, setClosedCategories] = useAtom(useClosedNavCategoriesAtom());
  const roomToParents = useAtomValue(roomToParentsAtom);
  const roomToSection = useRoomToSection();
  // Every room under this space, at any depth: what its custom sections can show.
  const spaceRooms = useSpaceChildren(
    allRoomsAtom,
    space.roomId,
    useRecursiveChildScopeFactory(mx, roomToParents),
  );
  const acceptsSectionDrop = useCallback(
    (roomId: string) => spaceRooms.includes(roomId),
    [spaceRooms],
  );

  const getRoom = useCallback(
    (rId: string): Room | undefined => {
      if (allJoinedRooms.has(rId)) {
        return mx.getRoom(rId) ?? undefined;
      }
      return undefined;
    },
    [mx, allJoinedRooms],
  );

  const roomOrderContent = useRoomOrderContent();
  const sortMode = getRoomSortMode(roomOrderContent, space.roomId);
  const { orders } = roomOrderContent;
  // Collapsed categories keep their unread rooms in view, and the custom mode falls back to
  // activity order, which only follows new messages through this map.
  const roomToUnread = useRoomToUnreadWhen(
    closedCategories.size > 0 || sortMode === 'custom',
    roomToUnreadAtom,
  );
  useRoomListRevision(mx, spaceRooms);
  const customOrders = useMemo(() => orders ?? {}, [orders]);
  const reorderRoom = useReorderRoom(space.roomId);

  const hierarchy = useSpaceJoinedHierarchy(
    space.roomId,
    getRoom,
    useCallback(
      (parentId, roomId) => {
        // A room in a custom section is listed there instead (empty while sections are off).
        if (roomToSection.has(roomId)) return true;
        if (!closedCategories.has(makeNavCategoryId(space.roomId, parentId))) {
          return false;
        }
        const showRoomAnyway =
          roomToUnread.has(roomId) || roomId === selectedRoomId || callEmbed?.roomId === roomId;
        return !showRoomAnyway;
      },
      [space.roomId, closedCategories, roomToSection, roomToUnread, selectedRoomId, callEmbed],
    ),
    useCallback(
      (sId) => closedCategories.has(makeNavCategoryId(space.roomId, sId)),
      [closedCategories, space.roomId],
    ),
    sortMode,
    customOrders,
  );

  // The rooms this nav renders, in hierarchy order — categories, custom order,
  // sort mode and collapsed sections already applied, since that is what the
  // hierarchy is. Space rows are headers rather than destinations, and an item
  // with no joined room renders nothing, so neither belongs in the order
  // keyboard navigation steps through.
  const listedRooms = useMemo(
    () =>
      hierarchy
        .filter((item) => !('space' in item))
        .map((item) => item.roomId)
        .filter((roomId) => {
          const room = getRoom(roomId);
          return room !== undefined && !room.isSpaceRoom();
        }),
    [hierarchy, getRoom],
  );
  useRegisterNavRoomOrder(10, listedRooms);

  const parentRooms = useMemo(
    () =>
      hierarchy
        .filter((item) => 'space' in item)
        .map((item) => getRoom(item.roomId))
        .filter((room): room is Room => room !== undefined),
    [hierarchy, getRoom],
  );
  const roomsPowerLevels = useRoomsPowerLevels(parentRooms);

  const canReorderInParent = useCallback(
    (parentId: string): boolean => {
      if (sortMode === 'custom') return true;

      const powerLevels = roomsPowerLevels.get(parentId);
      if (!powerLevels || !getRoom(parentId)) return false;

      const creators = getRoomCreatorsForRoomId(mx, parentId);
      const permissions = getRoomPermissionsAPI(creators, powerLevels);
      return permissions.stateEvent(StateEvent.SpaceChild, mx.getSafeUserId());
    },
    [mx, getRoom, roomsPowerLevels, sortMode],
  );

  const [reorderState, handleReorder] = useAsyncCallback(
    useCallback(
      async (
        parentId: string,
        fromRoomId: string,
        toRoomId: string,
        position: RoomDropPosition,
      ) => {
        const sectionRooms = hierarchy.filter(
          (item) => !('space' in item) && item.parentId === parentId,
        );
        const orderedRoomIds = sectionRooms.map((item) => item.roomId);
        const filtered = orderedRoomIds.filter((roomId) => roomId !== fromRoomId);
        const toIndex = filtered.indexOf(toRoomId);
        if (toIndex === -1) return;
        const insertIndex = position === 'after' ? toIndex + 1 : toIndex;
        if (orderedRoomIds.indexOf(fromRoomId) === insertIndex) return;
        filtered.splice(insertIndex, 0, fromRoomId);

        if (sortMode === 'custom') {
          reorderRoom(parentId, filtered);
          return;
        }

        if (!canReorderInParent(parentId)) return;

        const itemByRoomId = new Map(sectionRooms.map((item) => [item.roomId, item]));
        const reorderedItems = filtered.flatMap((roomId) => {
          const item = itemByRoomId.get(roomId);
          return item ? [item] : [];
        });
        const currentOrders = reorderedItems.map((item) => {
          if (item.roomId === fromRoomId) return undefined;
          if (typeof item.content.order === 'string' && lex.has(item.content.order)) {
            return item.content.order;
          }
          return undefined;
        });
        const newOrders = orderKeys(lex, currentOrders);
        if (!newOrders) return;

        const reorders = newOrders
          .map((orderKey, index) => ({ item: reorderedItems[index], orderKey }))
          .filter(({ orderKey }, index) => orderKey !== currentOrders[index]);

        warnFailures(
          'reorder',
          await rateLimitedActions(reorders, ({ item, orderKey }) =>
            mx.sendStateEvent(
              parentId,
              StateEvent.SpaceChild as any,
              { ...item.content, order: orderKey },
              item.roomId,
            ),
          ),
        );
      },
      [mx, hierarchy, sortMode, reorderRoom, canReorderInParent, lex],
    ),
  );

  // Key rows by what they show, not by position: the list re-sorts, and an
  // open context menu or a drag in progress must stay with its room. A room
  // can sit under several parents, so the parent is part of the key.
  const getHierarchyKey = (index: number): string => {
    const item = hierarchy[index];
    if (!item) return `i${index}`;
    return 'space' in item ? `s:${item.roomId}` : `r:${item.parentId}:${item.roomId}`;
  };

  // Sections above the hierarchy push it down the scroll container by more than the old
  // lobby rows did, so the virtualizer needs the real offset.
  const hierarchyRef = useRef<HTMLDivElement>(null);
  const hierarchyMargin = useScrollMargin(scrollRef, hierarchyRef);

  const virtualizer = useVirtualizer({
    count: hierarchy.length,
    getItemKey: getHierarchyKey,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 0,
    overscan: 10,
    scrollMargin: hierarchyMargin,
  });

  const handleCategoryClick = useCategoryHandler(setClosedCategories, (categoryId) =>
    closedCategories.has(categoryId),
  );

  const getToLink = (roomId: string) =>
    getSpaceRoomPath(spaceIdOrAlias, getCanonicalAliasOrRoomId(mx, roomId));

  return (
    <PageNav label={space.name} resizable>
      <SpaceHeader />
      <PageNavContent scrollRef={scrollRef}>
        <Box direction="Column" gap="300">
          {tombstoneEvent && (
            <SpaceTombstone
              roomId={space.roomId}
              replacementRoomId={tombstoneEvent.getContent().replacement_room}
            />
          )}
          <NavCategory>
            <NavItem variant="Background" radii="400" aria-selected={lobbySelected}>
              <NavLink to={getSpaceLobbyPath(getCanonicalAliasOrRoomId(mx, space.roomId))}>
                <NavItemContent>
                  <Box as="span" grow="Yes" alignItems="Center" gap="200">
                    <Avatar size="200" radii="400">
                      <Icon src={Icons.Flag} size="100" filled={lobbySelected} />
                    </Avatar>
                    <Box as="span" grow="Yes">
                      <Text as="span" size="Inherit" truncate>
                        Lobby
                      </Text>
                    </Box>
                  </Box>
                </NavItemContent>
              </NavLink>
            </NavItem>
            <NavItem variant="Background" radii="400" aria-selected={searchSelected}>
              <NavLink to={getSpaceSearchPath(getCanonicalAliasOrRoomId(mx, space.roomId))}>
                <NavItemContent>
                  <Box as="span" grow="Yes" alignItems="Center" gap="200">
                    <Avatar size="200" radii="400">
                      <Icon src={Icons.Search} size="100" filled={searchSelected} />
                    </Avatar>
                    <Box as="span" grow="Yes">
                      <Text as="span" size="Inherit" truncate>
                        Message Search
                      </Text>
                    </Box>
                  </Box>
                </NavItemContent>
              </NavLink>
            </NavItem>
          </NavCategory>
          <RoomSectionsNav
            roomIds={spaceRooms}
            spaceKey={space.roomId}
            placement="above"
            scrollRef={scrollRef}
            getLinkPath={getToLink}
          />
          <PlainListDropTarget accepts={acceptsSectionDrop}>
            <NavCategory
              ref={hierarchyRef}
              style={{
                height: virtualizer.getTotalSize(),
                position: 'relative',
              }}
            >
              {virtualizer.getVirtualItems().map((vItem) => {
                const { roomId } = hierarchy[vItem.index] ?? {};
                const room = mx.getRoom(roomId);
                if (!room) return null;

                if (room.isSpaceRoom()) {
                  const categoryId = makeNavCategoryId(space.roomId, roomId);

                  return (
                    <VirtualTile
                      virtualItem={vItem}
                      scrollMargin={hierarchyMargin}
                      key={getHierarchyKey(vItem.index)}
                      ref={virtualizer.measureElement}
                    >
                      <div
                        style={{ paddingTop: vItem.index === 0 ? undefined : config.space.S400 }}
                      >
                        <NavCategoryHeader>
                          <RoomNavCategoryButton
                            data-category-id={categoryId}
                            onClick={handleCategoryClick}
                            closed={closedCategories.has(categoryId)}
                          >
                            {roomId === space.roomId ? 'Rooms' : stripOptionalText(room?.name)}
                          </RoomNavCategoryButton>
                        </NavCategoryHeader>
                      </div>
                    </VirtualTile>
                  );
                }

                return (
                  <VirtualTile
                    virtualItem={vItem}
                    scrollMargin={hierarchyMargin}
                    key={getHierarchyKey(vItem.index)}
                    ref={virtualizer.measureElement}
                  >
                    {(() => {
                      const item = hierarchy[vItem.index];
                      const parentId = item && !('space' in item) ? item.parentId : space.roomId;
                      return (
                        <SortableRoomNavItem
                          room={room}
                          selected={selectedRoomId === roomId}
                          showAvatar={mDirects.has(roomId)}
                          direct={mDirects.has(roomId)}
                          linkPath={getToLink(roomId)}
                          notificationMode={getRoomNotificationMode(
                            notificationPreferences,
                            room.roomId,
                          )}
                          parentId={parentId}
                          onReorder={handleReorder}
                          canReorder={
                            reorderState.status !== AsyncStatus.Loading &&
                            canReorderInParent(parentId)
                          }
                        />
                      );
                    })()}
                  </VirtualTile>
                );
              })}
            </NavCategory>
          </PlainListDropTarget>
          <RoomSectionsNav
            roomIds={spaceRooms}
            spaceKey={space.roomId}
            placement="below"
            scrollRef={scrollRef}
            getLinkPath={getToLink}
          />
        </Box>
      </PageNavContent>
    </PageNav>
  );
}
