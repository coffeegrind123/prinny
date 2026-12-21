import { useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Chip,
  Header,
  Icon,
  IconButton,
  Icons,
  Scroll,
  Spinner,
  Text,
  color,
  config,
} from 'folds';
import { MatrixEvent, MatrixEventEvent, Room } from 'matrix-js-sdk';
import { ThreadListEntry, ThreadListFilter, useThreadList } from '../../../hooks/useThreadList';
import { useRoomThreadUnreads } from '../../../state/threadUnreads';
import { useSetting } from '../../../state/hooks/settings';
import { settingsAtom } from '../../../state/settings';
import { Time } from '../../../components/message';
import { getMemberDisplayName } from '../../../utils/room';
import { getMxIdLocalPart } from '../../../utils/matrix';
import { ThreadUnread, threadRootPreview } from '../../../utils/threads';
import { ThreadPanelHeader } from './ThreadPanel.css';

/** Re-renders when `mEvent` finishes decrypting, so its preview stops saying "Encrypted". */
const useDecryptedRevision = (mEvent: MatrixEvent): number => {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!mEvent.isBeingDecrypted() && !mEvent.isEncrypted()) return undefined;
    const handle = () => setRevision((n) => n + 1);
    mEvent.on(MatrixEventEvent.Decrypted, handle);
    return () => {
      mEvent.removeListener(MatrixEventEvent.Decrypted, handle);
    };
  }, [mEvent]);
  return revision;
};

type ThreadRowProps = {
  room: Room;
  entry: ThreadListEntry;
  unread?: ThreadUnread;
  hour24Clock: boolean;
  dateFormatString: string;
  onOpen: (rootId: string) => void;
};

function ThreadRow({ room, entry, unread, hour24Clock, dateFormatString, onOpen }: ThreadRowProps) {
  const { root } = entry;
  useDecryptedRevision(root);

  const senderId = root.getSender() ?? '';
  const senderName = getMemberDisplayName(room, senderId) ?? getMxIdLocalPart(senderId) ?? senderId;
  const { bundle } = entry;
  const count = bundle?.count;
  const latestSender = bundle?.latest_event?.sender;
  const latestName = latestSender
    ? (getMemberDisplayName(room, latestSender) ?? getMxIdLocalPart(latestSender) ?? latestSender)
    : undefined;

  const hasUnread = !!unread && unread.total > 0;
  const hasHighlight = !!unread && unread.highlight > 0;

  return (
    <Box
      as="button"
      type="button"
      direction="Column"
      gap="100"
      onClick={() => onOpen(entry.rootId)}
      style={{
        padding: config.space.S300,
        background: 'none',
        border: 'none',
        borderBottom: `${config.borderWidth.B300} solid ${color.SurfaceVariant.ContainerLine}`,
        textAlign: 'left',
        cursor: 'pointer',
        width: '100%',
        minWidth: 0,
      }}
    >
      <Box gap="200" alignItems="Center">
        <Box grow="Yes" style={{ minWidth: 0 }}>
          <Text size="T300" truncate>
            <b>{senderName}</b>
          </Text>
        </Box>
        <Time
          ts={entry.activityTs}
          compact={false}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
          size="T200"
          priority="300"
        />
      </Box>
      <Text size="T300" priority={hasUnread ? '500' : '400'} truncate>
        {threadRootPreview(root)}
      </Text>
      <Box gap="200" alignItems="Center">
        <Icon size="50" src={Icons.Message} />
        <Text size="T200" style={{ color: color.Primary.Main }}>
          {typeof count === 'number' ? `${count} ${count === 1 ? 'reply' : 'replies'}` : 'Thread'}
        </Text>
        {latestName && (
          <Box grow="Yes" style={{ minWidth: 0 }}>
            <Text size="T200" priority="300" truncate>
              {`last from ${latestName}`}
            </Text>
          </Box>
        )}
        {hasUnread && (
          <Badge
            size="400"
            variant={hasHighlight ? 'Success' : 'Secondary'}
            fill="Solid"
            radii="Pill"
            aria-label={`${unread.total} unread`}
          >
            <Text as="span" size="L400">
              {unread.total}
            </Text>
          </Badge>
        )}
      </Box>
    </Box>
  );
}

type ThreadListPanelProps = {
  room: Room;
  onOpen: (rootId: string) => void;
  onClose: () => void;
};

/**
 * The room's threads: Element's thread panel. "All threads" and "My threads"
 * (started or replied to by you), newest activity first, each with its reply
 * count and unread count. Opening one shows it in the thread view, which has a
 * Back button to this list.
 */
export function ThreadListPanel({ room, onOpen, onClose }: ThreadListPanelProps) {
  const [filter, setFilter] = useState(ThreadListFilter.All);
  const { threads, loading, unsupported, error, canPaginate, paginate } = useThreadList(
    room,
    filter,
  );
  const unreads = useRoomThreadUnreads(room.roomId);
  const [hour24Clock] = useSetting(settingsAtom, 'hour24Clock');
  const [dateFormatString] = useSetting(settingsAtom, 'dateFormatString');

  // The unread threads come first in the list's own order; the rest follow.
  const ordered = [
    ...threads.filter((entry) => unreads.has(entry.rootId)),
    ...threads.filter((entry) => !unreads.has(entry.rootId)),
  ];

  return (
    <Box grow="Yes" direction="Column" style={{ minWidth: 0 }}>
      <Header
        className={ThreadPanelHeader}
        size="600"
        style={{
          padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
          borderBottomWidth: config.borderWidth.B300,
        }}
        variant="Background"
      >
        <Box grow="Yes" alignItems="Center" gap="200">
          <Icon size="200" src={Icons.Thread} />
          <Text size="H4" truncate>
            Threads
          </Text>
        </Box>
        <Box shrink="No">
          <IconButton
            onClick={onClose}
            variant="Background"
            size="300"
            radii="300"
            aria-label="Close threads"
          >
            <Icon src={Icons.Cross} />
          </IconButton>
        </Box>
      </Header>

      <Box gap="200" style={{ padding: config.space.S200 }} role="tablist">
        {[
          { value: ThreadListFilter.All, label: 'All threads' },
          { value: ThreadListFilter.Mine, label: 'My threads' },
        ].map((option) => (
          <Chip
            key={option.value}
            role="tab"
            aria-selected={filter === option.value}
            variant={filter === option.value ? 'Primary' : 'SurfaceVariant'}
            radii="Pill"
            outlined
            onClick={() => setFilter(option.value)}
          >
            <Text size="T200">{option.label}</Text>
          </Chip>
        ))}
      </Box>

      <Box grow="Yes">
        <Scroll size="300" hideTrack visibility="Hover">
          <Box direction="Column">
            {unsupported && (
              <Text size="T200" priority="300" style={{ padding: config.space.S400 }}>
                Your homeserver cannot list threads. Threads still open from their message in the
                room.
              </Text>
            )}

            {!unsupported &&
              ordered.map((entry) => (
                <ThreadRow
                  key={entry.rootId}
                  room={room}
                  entry={entry}
                  unread={unreads.get(entry.rootId)}
                  hour24Clock={hour24Clock}
                  dateFormatString={dateFormatString}
                  onOpen={onOpen}
                />
              ))}

            {!unsupported && !loading && !error && threads.length === 0 && (
              <Text size="T200" priority="300" style={{ padding: config.space.S400 }}>
                {filter === ThreadListFilter.Mine
                  ? "You haven't started or replied to a thread in this room."
                  : 'No threads in this room yet. Start one with Reply in Thread on any message.'}
              </Text>
            )}

            {error && (
              <Text size="T200" style={{ padding: config.space.S400, color: color.Critical.Main }}>
                Threads could not be loaded.
              </Text>
            )}

            {loading && (
              <Box justifyContent="Center" style={{ padding: config.space.S400 }}>
                <Spinner variant="Secondary" size="400" />
              </Box>
            )}

            {canPaginate && (
              <Box justifyContent="Center" style={{ padding: config.space.S200 }}>
                <Button
                  size="300"
                  radii="300"
                  variant="Secondary"
                  fill="Soft"
                  outlined
                  onClick={paginate}
                >
                  <Text size="B300">Load more threads</Text>
                </Button>
              </Box>
            )}
          </Box>
        </Scroll>
      </Box>
    </Box>
  );
}
