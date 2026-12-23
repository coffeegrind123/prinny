import { MouseEventHandler, forwardRef, useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { Box, Header, Icon, Icons, PopOut, RectCords, Scroll, Text, config, toRem } from 'folds';
import { Menu, MenuItem, MenuKind } from '../../components/menu';
import { FocusTrap } from '../../components/focus-trap';
import { Room } from 'matrix-js-sdk';
import { threadUnreadsAtom } from '../../state/threadUnreads';
import { threadViewAtom } from '../../state/threadView';
import { ThreadUnread, sumThreadUnreads } from '../../utils/threads';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useRoomNavigate } from '../../hooks/useRoomNavigate';
import { useRoomName } from '../../hooks/useRoomMeta';
import { UnreadBadge } from '../../components/unread-badge';
import { stopPropagation } from '../../utils/keyboard';

export type ThreadActivityRoom = {
  room: Room;
  threads: number;
  unread: ThreadUnread;
};

/** Rooms with unread thread messages: mentions first, then by count. */
export const useThreadActivity = (): { rooms: ThreadActivityRoom[]; unread: ThreadUnread } => {
  const mx = useMatrixClient();
  const unreads = useAtomValue(threadUnreadsAtom);

  const rooms: ThreadActivityRoom[] = [];
  unreads.forEach((threads, roomId) => {
    const room = mx.getRoom(roomId);
    if (!room) return;
    rooms.push({ room, threads: threads.size, unread: sumThreadUnreads(threads.values()) });
  });
  rooms.sort(
    (a, b) =>
      Number(b.unread.highlight > 0) - Number(a.unread.highlight > 0) ||
      b.unread.total - a.unread.total ||
      a.room.name.localeCompare(b.room.name),
  );

  return { rooms, unread: sumThreadUnreads(rooms.map((entry) => entry.unread)) };
};

function ThreadActivityItem({
  entry,
  onOpen,
}: {
  entry: ThreadActivityRoom;
  onOpen: (roomId: string) => void;
}) {
  const name = useRoomName(entry.room);
  return (
    <MenuItem
      size="300"
      radii="300"
      onClick={() => onOpen(entry.room.roomId)}
      after={<UnreadBadge highlight={entry.unread.highlight > 0} count={entry.unread.total} />}
    >
      <Box direction="Column" style={{ minWidth: 0, flexGrow: 1 }}>
        <Text as="span" size="T300" truncate>
          {name}
        </Text>
        <Text as="span" size="T200" priority="300" truncate>
          {entry.threads === 1 ? '1 thread' : `${entry.threads} threads`}
        </Text>
      </Box>
    </MenuItem>
  );
}

type ThreadActivityMenuProps = {
  requestClose: () => void;
};

/**
 * Element's Threads Activity Centre: every room with unread thread messages,
 * across spaces. Picking one opens that room with its thread list showing.
 */
export const ThreadActivityMenu = forwardRef<HTMLDivElement, ThreadActivityMenuProps>(
  ({ requestClose }, ref) => {
    const { rooms } = useThreadActivity();
    const { navigateRoom } = useRoomNavigate();
    const setThreadView = useSetAtom(threadViewAtom);

    const handleOpen = (roomId: string) => {
      navigateRoom(roomId);
      setThreadView({ roomId });
      requestClose();
    };

    return (
      <Menu
        kind={MenuKind.Panel}
        aria-label="Threads"
        ref={ref}
        data-thread-activity-menu
        tabIndex={-1}
        style={{
          width: toRem(280),
          maxHeight: toRem(420),
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Header size="400" style={{ padding: `0 ${config.space.S300}` }}>
          <Box grow="Yes" alignItems="Center" gap="200">
            <Icon size="100" src={Icons.Thread} />
            <Text size="H5">Threads activity</Text>
          </Box>
        </Header>
        <Scroll size="300" hideTrack visibility="Hover">
          <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
            {rooms.length === 0 ? (
              <Text size="T200" priority="300" style={{ padding: config.space.S300 }}>
                No unread threads.
              </Text>
            ) : (
              rooms.map((entry) => (
                <ThreadActivityItem key={entry.room.roomId} entry={entry} onOpen={handleOpen} />
              ))
            )}
          </Box>
        </Scroll>
      </Menu>
    );
  },
);

/** Anchors the activity menu to whatever trigger opened it. */
export const useThreadActivityMenu = () => {
  const [anchor, setAnchor] = useState<RectCords>();

  const open: MouseEventHandler<HTMLElement> = (evt) => {
    setAnchor(anchor ? undefined : evt.currentTarget.getBoundingClientRect());
  };

  const menu = (position: 'Right' | 'Bottom') => (
    <PopOut
      anchor={anchor}
      position={position}
      align="End"
      content={
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            // With no unread threads the menu has no control, and the trap throws without a fallback.
            fallbackFocus: '[data-thread-activity-menu]',
            returnFocusOnDeactivate: false,
            onDeactivate: () => setAnchor(undefined),
            clickOutsideDeactivates: true,
            isKeyForward: (evt: KeyboardEvent) => evt.key === 'ArrowDown',
            isKeyBackward: (evt: KeyboardEvent) => evt.key === 'ArrowUp',
            escapeDeactivates: stopPropagation,
          }}
        >
          <ThreadActivityMenu requestClose={() => setAnchor(undefined)} />
        </FocusTrap>
      }
    />
  );

  return { open, isOpen: !!anchor, menu };
};
