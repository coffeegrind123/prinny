import { useEffect, useMemo, useState } from 'react';
import { Badge, Box, Icon, Icons, Text, color, config } from 'folds';
import { MatrixEvent, Room, RoomEvent } from 'matrix-js-sdk';
import { THREAD_RELATION_TYPE } from 'matrix-js-sdk/lib/models/thread';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { getMemberDisplayName } from '../../../utils/room';
import { getMxIdLocalPart } from '../../../utils/matrix';
import { useThreadUnread } from '../../../state/threadUnreads';
import { ThreadBundle } from '../../../utils/threads';

type ThreadSummaryProps = {
  room: Room;
  mEvent: MatrixEvent;
  onClick: (rootId: string) => void;
};

/**
 * The "N replies" tile under a message that started a thread.
 *
 * Without it a thread root looks like any other message and the replies are
 * only findable by scrolling — which is the actual complaint about threads in
 * this client, more than the missing panel itself.
 *
 * Counts come from the server's bundled aggregation where available, and fall
 * back to counting what the local timeline holds. The two can disagree while a
 * room is still loading; the bundle is the more truthful of the two, so it wins
 * for everything up to its own latest reply. Replies newer than that are added
 * on top: the bundle is a snapshot taken when the root was fetched, and a root
 * kept from an earlier session (the sync cache) still carries the old one.
 */
export function ThreadSummary({ room, mEvent, onClick }: ThreadSummaryProps) {
  const mx = useMatrixClient();
  const rootId = mEvent.getId();
  const unread = useThreadUnread(room.roomId, rootId ?? '');

  // The root's row does not re-render when a reply arrives (with replies
  // hidden from the timeline nothing near it changes), so the count listens
  // for its own thread's replies.
  const [liveRevision, setLiveRevision] = useState(0);
  useEffect(() => {
    if (!rootId) return undefined;
    const handleTimeline = (event: MatrixEvent) => {
      if (event.threadRootId === rootId && event.getId() !== rootId) {
        setLiveRevision((n) => n + 1);
      }
    };
    room.on(RoomEvent.Timeline, handleTimeline);
    return () => {
      room.removeListener(RoomEvent.Timeline, handleTimeline);
    };
  }, [room, rootId]);

  const summary = useMemo(() => {
    if (!rootId) return undefined;

    const bundled = mEvent.getServerAggregatedRelation(THREAD_RELATION_TYPE.name) as
      ThreadBundle | undefined;

    let count = typeof bundled?.count === 'number' ? bundled.count : 0;
    let participated = bundled?.current_user_participated === true;
    const bundleLatestId = bundled?.latest_event?.event_id;
    const bundleLatestTs = bundled?.latest_event?.origin_server_ts ?? 0;
    let latestTs = bundleLatestTs;
    let latestSender = bundled?.latest_event?.sender;

    room
      .getUnfilteredTimelineSet()
      .getLiveTimeline()
      .getEvents()
      .forEach((event) => {
        if (event.threadRootId !== rootId || event.getId() === rootId) return;
        if (!bundled) count += 1;
        else if (event.getTs() > bundleLatestTs && event.getId() !== bundleLatestId) count += 1;
        if (event.getSender() === mx.getUserId()) participated = true;
        if (event.getTs() > latestTs) {
          latestTs = event.getTs();
          latestSender = event.getSender() ?? undefined;
        }
      });

    if (count === 0) return undefined;
    return { count, participated, latestSender };
    // `liveRevision` is the signal that a reply arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, mEvent, rootId, mx, liveRevision]);

  if (!rootId || !summary) return null;

  const senderName = summary.latestSender
    ? (getMemberDisplayName(room, summary.latestSender) ??
      getMxIdLocalPart(summary.latestSender) ??
      summary.latestSender)
    : undefined;

  return (
    <Box
      as="button"
      type="button"
      data-thread-summary
      alignItems="Center"
      gap="200"
      onClick={() => onClick(rootId)}
      style={{
        marginTop: config.space.S100,
        padding: `${config.space.S100} ${config.space.S200}`,
        background: 'none',
        border: `${config.borderWidth.B300} solid ${color.SurfaceVariant.ContainerLine}`,
        borderRadius: config.radii.R300,
        cursor: 'pointer',
        maxWidth: '100%',
        minWidth: 0,
      }}
    >
      <Box shrink="No">
        <Icon size="50" src={Icons.Message} />
      </Box>
      <Text size="T200" style={{ color: color.Primary.Main }}>
        {summary.count === 1 ? '1 reply' : `${summary.count} replies`}
      </Text>
      {senderName && (
        <Text size="T200" priority="300" truncate>
          {`last from ${senderName}`}
        </Text>
      )}
      {unread && unread.total > 0 ? (
        <Badge
          as="span"
          size="400"
          variant={unread.highlight > 0 ? 'Success' : 'Secondary'}
          fill="Solid"
          radii="Pill"
          aria-label={`${unread.total} unread`}
        >
          <Text as="span" size="L400">
            {unread.total}
          </Text>
        </Badge>
      ) : (
        summary.participated && (
          <Badge as="span" size="200" variant="Primary" fill="Solid" radii="Pill" />
        )
      )}
    </Box>
  );
}
