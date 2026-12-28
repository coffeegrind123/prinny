/* eslint-disable react/destructuring-assignment */
import React, {
  ClipboardEventHandler,
  Dispatch,
  MouseEventHandler,
  MutableRefObject,
  ReactNode,
  RefObject,
  SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Direction,
  EventStatus,
  EventTimeline,
  EventTimelineSet,
  EventTimelineSetHandlerMap,
  EventType,
  IContent,
  MatrixClient,
  MatrixEvent,
  MsgType,
  RelationType,
  Room,
  RoomEvent,
  RoomEventHandlerMap,
} from 'matrix-js-sdk';
import { M_POLL_START } from 'matrix-js-sdk/lib/@types/polls';
import { HTMLReactParserOptions } from 'html-react-parser';
import classNames from 'classnames';
import { Editor } from 'slate';
import to from '../../utils/await-to';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  Badge,
  Box,
  Chip,
  ContainerColor,
  Icon,
  Icons,
  Line,
  Scroll,
  Text,
  as,
  config,
  toRem,
} from 'folds';
import { Opts as LinkifyOpts } from 'linkifyjs';
import { useTranslation } from 'react-i18next';
import { eventWithShortcode, factoryEventSentBy, getMxIdLocalPart } from '../../utils/matrix';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useVirtualPaginator, ItemRange } from '../../hooks/useVirtualPaginator';
import { useScrollContentAnchor } from '../../hooks/useScrollContentAnchor';
import { useScrollTargetHold } from '../../hooks/useScrollTargetHold';
import { useAlive } from '../../hooks/useAlive';
import { editableActiveElement, scrollToBottom } from '../../utils/dom';
import { setActiveTimelineScrollContainer } from '../../components/global-keybinds/GlobalKeybinds';
import { MessageKeybinds } from './MessageKeybinds';
import {
  DefaultPlaceholder,
  CompactPlaceholder,
  Reply,
  InlineUsername,
  MessageBase,
  MessageUnsupportedContent,
  MessageFailedContent,
  Time,
  MessageNotDecryptedContent,
  RedactedContent,
  MSticker,
  ImageContent,
  EventContent,
  MediaRunGrid,
} from '../../components/message';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { useRoomMembersRevision } from '../../hooks/useRoomMembersRevision';
import { TimelineRowCache, timelineRowInputs } from '../../utils/timelineRowCache';
import { isTileContent, nameMediaRuns, splitMediaRuns } from '../../utils/mediaRuns';
import {
  factoryRenderLinkifyWithMention,
  getReactCustomHtmlParser,
  LINKIFY_OPTS,
  makeMentionCustomProps,
  renderMatrixMention,
} from '../../plugins/react-custom-html-parser';
import {
  decryptAllTimelineEvent,
  findRoomEventById,
  getEditedEvent,
  getReplyDraftBody,
  getEventReactions,
  getMemberDisplayName,
  getReactionContent,
  matchingReactionKey,
  isMembershipChanged,
  reactionOrEditEvent,
  redactEventOptimistically,
  roomHaveNotification,
  roomHaveUnread,
  receiptIncludesUser,
} from '../../utils/room';
import { useSetting } from '../../state/hooks/settings';
import { LinkPreviewGrouping, MessageLayout, settingsAtom } from '../../state/settings';
import { useMatrixEventRenderer } from '../../hooks/useMatrixEventRenderer';
import { Reactions, Message, Event, EncryptedContent } from './message';
import { MembershipEventGroup } from './message/MembershipEventGroup';
import { groupMembershipRuns } from '../../utils/membershipSummary';
import { useMemberEventParser } from '../../hooks/useMemberEventParser';
import * as customHtmlCss from '../../styles/CustomHtml.css';
import { RoomIntro } from '../../components/room-intro';
import {
  getIntersectionObserverEntry,
  useIntersectionObserver,
} from '../../hooks/useIntersectionObserver';
import { markAsRead, releaseAutoMarkAsRead } from '../../utils/notifications';
import { useIsRoomBackdrop } from '../../hooks/useRoomBackdrop';
import { useDebounce } from '../../hooks/useDebounce';
import { getResizeObserverEntry, useResizeObserver } from '../../hooks/useResizeObserver';
import * as css from './RoomTimeline.css';
import { inSameDay, minuteDifference, timeDayMonthYear, today, yesterday } from '../../utils/time';
import { moveCursor, safeFocusEditor } from '../../components/editor';
import { roomIdToReplyDraftAtomFamily } from '../../state/room/roomInputDrafts';
import { usePowerLevelsContext } from '../../hooks/usePowerLevels';
import { GetContentCallback, MessageEvent, StateEvent } from '../../../types/matrix/room';
import { useDocumentFocusChange } from '../../hooks/useDocumentFocusChange';
import { isUserActive } from '../../state/idle';
import { RenderMessageContent } from '../../components/RenderMessageContent';
import { PolicyHiddenContent, PolicyRuleChangeText } from '../../components/policy-hidden';
import { ALL_RULE_TYPES } from '../../utils/policyLists';
import { Image } from '../../components/media';
import { roomToParentsAtom } from '../../state/room/roomToParents';
import { useMentionClickHandler } from '../../hooks/useMentionClickHandler';
import { useSpoilerClickHandler } from '../../hooks/useSpoilerClickHandler';
import { useRoomNavigate } from '../../hooks/useRoomNavigate';
import { useMediaAuthentication } from '../../hooks/useMediaAuthentication';
import { useMediaAutoLoad } from '../../hooks/useMediaPreview';
import { useKatex } from '../../hooks/useKatex';
import { chatEffectAtom } from './ChatEffects';
import { effectForBody, effectForMsgType } from '../../plugins/effects';
import { PollContent } from '../../components/message/content/PollContent';
import { BotKeyboard } from '../../components/message/content/BotKeyboard';
import { BotContentKey, sanitizeReplyMarkup } from '../../../types/matrix/bot';
import { botDisplayContent } from '../../utils/bot';
import {
  getPerMessageProfile,
  profileGroupKey,
  stripProfileFallback,
} from '../../utils/perMessageProfile';
import { MapView } from '../../components/map';
import { useMapStyleUrl, useMapsEnabled } from '../../hooks/useMapStyleUrl';
import { ThreadSummary } from './thread/ThreadSummary';
import { isThreadReply } from '../../utils/threads';
import { threadViewAtom } from '../../state/threadView';
import { MessageAnnouncer } from './MessageAnnouncer';
import { manageRows } from './rovingRows';
import { useIgnoredUsers } from '../../hooks/useIgnoredUsers';
import { useImagePackRooms } from '../../hooks/useImagePackRooms';
import { useIsDirectRoom } from '../../hooks/useRoom';
import { useUserProfileClick } from '../../hooks/useUserProfileClick';
import { useRoomCreators } from '../../hooks/useRoomCreators';
import { useRoomPermissions } from '../../hooks/useRoomPermissions';
import { useAccessiblePowerTagColors, useGetMemberPowerTag } from '../../hooks/useMemberPowerTag';
import { useTheme } from '../../hooks/useTheme';
import { useRoomCreatorsTag } from '../../hooks/useRoomCreatorsTag';
import { usePowerLevelTags } from '../../hooks/usePowerLevelTags';
import { eventToTranscriptLine, TranscriptForm } from '../../utils/copyTranscript';
import { usePrivateReceipt } from '../../hooks/usePrivateReceipt';
import { useDecryptedRelation } from '../../hooks/useDecryptedRelation';
import { useDecryptedRunContent } from '../../hooks/useDecryptedRunContent';
import { usePolicyMatcher } from '../../hooks/usePolicyLists';
import { LinkRunProvider } from '../../components/url-preview';
import { isMediaAutoEmbedUrl } from '../../utils/mediaAutoEmbed';
import { extractPreviewUrls } from '../../utils/messageUrls';
import {
  buildLinkRuns,
  isLinkOnlyBody,
  messagePreviewLinks,
  SentPreviewLink,
} from '../../utils/linkPreviews';

const TimelineFloat = as<'div', css.TimelineFloatVariants>(
  ({ position, className, ...props }, ref) => (
    <Box
      className={classNames(css.TimelineFloat({ position }), className)}
      justifyContent="Center"
      alignItems="Center"
      gap="200"
      {...props}
      ref={ref}
    />
  ),
);

const TimelineDivider = as<'div', { variant?: ContainerColor | 'Inherit' }>(
  ({ variant, children, ...props }, ref) => (
    <Box gap="100" justifyContent="Center" alignItems="Center" {...props} ref={ref}>
      <Line style={{ flexGrow: 1 }} variant={variant} size="300" />
      {children}
      <Line style={{ flexGrow: 1 }} variant={variant} size="300" />
    </Box>
  ),
);

export const getLiveTimeline = (room: Room): EventTimeline =>
  room.getUnfilteredTimelineSet().getLiveTimeline();

// A live event only warrants moving the viewport (scroll-to-bottom / jump to
// live edge) when it produces a NEW visible message row. Reactions, edits and
// redactions mutate existing rows in place — matching the render filter, which
// skips events that carry a relation or are redactions — so they must not yank
// the timeline. Without this, reacting to a message (an `m.reaction` event you
// "sent") triggered the scroll-on-send path and jumped to the most recent
// message.
const isLiveDisplayEvent = (mEvent: MatrixEvent): boolean => {
  if (mEvent.getType() === EventType.Reaction) return false;
  if (mEvent.isRedaction()) return false;
  const relation = mEvent.getRelation();
  if (
    relation?.rel_type === RelationType.Annotation ||
    relation?.rel_type === RelationType.Replace
  ) {
    return false;
  }
  return true;
};

export const getEventTimeline = (room: Room, eventId: string): EventTimeline | undefined => {
  const timelineSet = room.getUnfilteredTimelineSet();
  return timelineSet.getTimelineForEvent(eventId) ?? undefined;
};

export const getFirstLinkedTimeline = (
  timeline: EventTimeline,
  direction: Direction,
): EventTimeline => {
  const linkedTm = timeline.getNeighbouringTimeline(direction);
  if (!linkedTm) return timeline;
  return getFirstLinkedTimeline(linkedTm, direction);
};

export const getLinkedTimelines = (timeline: EventTimeline): EventTimeline[] => {
  const firstTimeline = getFirstLinkedTimeline(timeline, Direction.Backward);
  const timelines: EventTimeline[] = [];

  for (
    let nextTimeline: EventTimeline | null = firstTimeline;
    nextTimeline;
    nextTimeline = nextTimeline.getNeighbouringTimeline(Direction.Forward)
  ) {
    timelines.push(nextTimeline);
  }
  return timelines;
};

export const timelineToEventsCount = (t: EventTimeline) => t.getEvents().length;
export const getTimelinesEventsCount = (timelines: EventTimeline[]): number => {
  const timelineEventCountReducer = (count: number, tm: EventTimeline) =>
    count + timelineToEventsCount(tm);
  return timelines.reduce(timelineEventCountReducer, 0);
};

export const getTimelineAndBaseIndex = (
  timelines: EventTimeline[],
  index: number,
): [EventTimeline | undefined, number] => {
  let uptoTimelineLen = 0;
  const timeline = timelines.find((t) => {
    uptoTimelineLen += t.getEvents().length;
    if (index < uptoTimelineLen) return true;
    return false;
  });
  if (!timeline) return [undefined, 0];
  return [timeline, uptoTimelineLen - timeline.getEvents().length];
};

export const getTimelineRelativeIndex = (absoluteIndex: number, timelineBaseIndex: number) =>
  absoluteIndex - timelineBaseIndex;

export const getTimelineEvent = (timeline: EventTimeline, index: number): MatrixEvent | undefined =>
  timeline.getEvents()[index];

export const getEventIdAbsoluteIndex = (
  timelines: EventTimeline[],
  eventTimeline: EventTimeline,
  eventId: string,
): number | undefined => {
  const timelineIndex = timelines.findIndex((t) => t === eventTimeline);
  if (timelineIndex === -1) return undefined;
  const eventIndex = eventTimeline.getEvents().findIndex((evt) => evt.getId() === eventId);
  if (eventIndex === -1) return undefined;
  const baseIndex = timelines
    .slice(0, timelineIndex)
    .reduce((accValue, timeline) => timeline.getEvents().length + accValue, 0);
  return baseIndex + eventIndex;
};

type RoomTimelineProps = {
  room: Room;
  eventId?: string;
  roomInputRef: RefObject<HTMLElement | null>;
  editor: Editor;
  /** Set to a function that scrolls to (loading it if needed) an event of this timeline. */
  openEventRef?: MutableRefObject<((eventId: string) => void) | undefined>;
};

const PAGINATION_LIMIT = 80;

/**
 * Within this many pixels of the bottom the timeline counts as following the
 * live end, so content that settles afterwards is not allowed to push the
 * newest message off-screen. Matches the intersection observer's `100px`
 * rootMargin, which is what decides the same question for arriving events.
 */
const FOLLOW_LIVE_END_PX = 120;

type Timeline = {
  linkedTimelines: EventTimeline[];
  range: ItemRange;
};

/**
 * One event of the rendered range that draws a row, before membership runs are
 * folded into summaries. The dividers are kept apart from the row because a
 * divider above the first event of a run has to go above the run's summary.
 */
type RenderedTimelineRow = {
  item: number;
  mEventId: string;
  mEvent: MatrixEvent;
  /** Drawn without a header, as part of the message group above. */
  collapsed: boolean;
  /** The message whose header stands over this one's group. */
  groupHeadEventId: string;
  eventJSX: ReactNode;
  newDividerJSX: ReactNode;
  dayDividerJSX: ReactNode;
};

/** The row around a grid of pictures; the attribute holds the item of its last message. */
const MEDIA_RUN_ROW = '[data-media-run]';
const isMediaRunRow = (row: HTMLElement): boolean => row.matches(MEDIA_RUN_ROW);
/** The item of the last message a row draws. */
const lastItemOf = (row: HTMLElement): number =>
  Number(row.dataset.mediaRun ?? row.dataset.messageItem);

const useEventTimelineLoader = (
  mx: MatrixClient,
  room: Room,
  onLoad: (eventId: string, linkedTimelines: EventTimeline[], evtAbsIndex: number) => void,
  onError: (err: Error | null) => void,
) => {
  const loadEventTimeline = useCallback(
    async (eventId: string) => {
      const [err, replyEvtTimeline] = await to(
        mx.getEventTimeline(room.getUnfilteredTimelineSet(), eventId),
      );
      if (!replyEvtTimeline) {
        onError(err ?? null);
        return;
      }
      const linkedTimelines = getLinkedTimelines(replyEvtTimeline);
      const absIndex = getEventIdAbsoluteIndex(linkedTimelines, replyEvtTimeline, eventId);

      if (absIndex === undefined) {
        onError(err ?? null);
        return;
      }

      onLoad(eventId, linkedTimelines, absIndex);
    },
    [mx, room, onLoad, onError],
  );

  return loadEventTimeline;
};

const useTimelinePagination = (
  mx: MatrixClient,
  timeline: Timeline,
  setTimeline: Dispatch<SetStateAction<Timeline>>,
  limit: number,
  /**
   * Set true for as long as this hook's own `/messages` is in flight, so
   * `useBackfillArrive` can tell our backfill from somebody else's — ours is
   * already accounted for by `recalibratePagination`, and counting it twice
   * would send the view further back than the events that arrived.
   */
  paginatingRef: MutableRefObject<boolean>,
  onStalled: (stalledTimeline: EventTimeline) => void,
) => {
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const alive = useAlive();
  // Keyed to the timeline and direction that stalled, so a jump to another
  // chain (a permalink) can paginate again. Jump to Latest rebuilds the SAME
  // live timeline objects, so it clears this explicitly (clearStall); a local
  // inside the memo below could not be reached from outside.
  const stalledRef = useRef<{ timeline: EventTimeline; backwards: boolean } | undefined>(undefined);

  const handleTimelinePagination = useMemo(() => {
    let fetching = false;

    const recalibratePagination = (
      linkedTimelines: EventTimeline[],
      timelinesEventsCount: number[],
      backwards: boolean,
    ) => {
      const topTimeline = linkedTimelines[0];
      const timelineMatch = (mt: EventTimeline) => (t: EventTimeline) => t === mt;

      const newLTimelines = getLinkedTimelines(topTimeline);
      const topTmIndex = newLTimelines.findIndex(timelineMatch(topTimeline));
      const topAddedTm = topTmIndex === -1 ? [] : newLTimelines.slice(0, topTmIndex);

      const topTmAddedEvt =
        timelineToEventsCount(newLTimelines[topTmIndex]) - timelinesEventsCount[0];
      const offsetRange = getTimelinesEventsCount(topAddedTm) + (backwards ? topTmAddedEvt : 0);

      setTimeline((currentTimeline) => ({
        linkedTimelines: newLTimelines,
        range:
          offsetRange > 0
            ? {
                start: currentTimeline.range.start + offsetRange,
                end: currentTimeline.range.end + offsetRange,
              }
            : { ...currentTimeline.range },
      }));
    };

    return async (backwards: boolean) => {
      if (fetching) return;
      const { linkedTimelines: lTimelines } = timelineRef.current;
      const timelinesEventsCount = lTimelines.map(timelineToEventsCount);

      const timelineToPaginate = backwards ? lTimelines[0] : lTimelines[lTimelines.length - 1];
      if (!timelineToPaginate) return;
      const stalledAt = stalledRef.current;
      if (stalledAt?.timeline === timelineToPaginate && stalledAt.backwards === backwards) return;

      // A permalink or jump swaps in another chain while we await the server
      // or decryption; a result for the old chain must not replace it.
      const isStale = () => {
        const current = timelineRef.current.linkedTimelines;
        return (
          current[0] !== lTimelines[0] ||
          current[current.length - 1] !== lTimelines[lTimelines.length - 1]
        );
      };

      const direction = backwards ? Direction.Backward : Direction.Forward;
      const paginationToken = timelineToPaginate.getPaginationToken(direction);
      if (
        !paginationToken &&
        getTimelinesEventsCount(lTimelines) !==
          getTimelinesEventsCount(getLinkedTimelines(timelineToPaginate))
      ) {
        recalibratePagination(lTimelines, timelinesEventsCount, backwards);
        return;
      }
      if (!paginationToken) {
        // Without a token (null, or the empty string some servers send) the
        // SDK requests `/messages` with no `from`, which returns the newest
        // page again: nothing is added and the paginator asks forever.
        console.warn(
          `[timeline] not paginating ${backwards ? 'back' : 'forward'} in ${timelineToPaginate.getRoomId()}: token is ${JSON.stringify(paginationToken)}`,
        );
        return;
      }

      const eventsBefore = getTimelinesEventsCount(getLinkedTimelines(timelineToPaginate));
      fetching = true;
      paginatingRef.current = true;
      try {
        const [err] = await to(
          mx.paginateEventTimeline(timelineToPaginate, {
            backwards,
            limit,
          }),
        );
        if (err) {
          // A homeserver that refuses one `/messages` must not cost the room
          // its pagination for the rest of the session. The lock used to leak
          // here — an early `return` with `fetching` still true — so a single
          // failed request left the timeline permanently unable to load older
          // messages, and the only symptom was scrolling that stopped working.
          console.warn('[timeline] pagination failed', err);
          return;
        }
        // No new events and the same token again means the server never saw
        // our `from` (an extension stripping it as a tracking parameter is
        // the known cause); asking again would repeat forever.
        if (
          getTimelinesEventsCount(getLinkedTimelines(timelineToPaginate)) === eventsBefore &&
          timelineToPaginate.getPaginationToken(direction) === paginationToken
        ) {
          console.warn(
            `[timeline] pagination made no progress in ${timelineToPaginate.getRoomId()}, giving up`,
          );
          if (isStale()) return;
          stalledRef.current = { timeline: timelineToPaginate, backwards };
          if (alive()) onStalled(timelineToPaginate);
          return;
        }
        const fetchedTimeline =
          timelineToPaginate.getNeighbouringTimeline(
            backwards ? Direction.Backward : Direction.Forward,
          ) ?? timelineToPaginate;
        // Decrypt all event ahead of render cycle
        const roomId = fetchedTimeline.getRoomId();
        const room = roomId ? mx.getRoom(roomId) : null;

        if (room?.hasEncryptionStateEvent()) {
          await to(decryptAllTimelineEvent(mx, fetchedTimeline));
        }

        if (alive() && !isStale()) {
          recalibratePagination(lTimelines, timelinesEventsCount, backwards);
        }
      } finally {
        fetching = false;
        paginatingRef.current = false;
      }
    };
  }, [mx, alive, setTimeline, limit, paginatingRef, onStalled]);
  const clearStall = useCallback(() => {
    stalledRef.current = undefined;
  }, []);
  return [handleTimelinePagination, clearStall] as const;
};

/**
 * Somebody else paginated this room's history, so shift the rendered window to
 * stay on the same messages.
 *
 * **The bug.** `range` is a pair of indices into the concatenation of
 * `linkedTimelines`, so it only means anything relative to how many events are
 * in front of it. Backwards pagination prepends events at the very top, which
 * moves every existing event further down that index space — and the timeline
 * accounted for this only when it had done the paginating itself
 * (`recalibratePagination`). Two other features paginate the SAME timeline
 * object, `room.getLiveTimeline()`: the media scan behind the gallery and the
 * feed (`useRoomMedia`), and in-room search (`useClientRoomSearch`). Opening a
 * photo from the timeline starts that scan, up to six pages of 80 events land
 * under the reader, `range` does not move, and the same indices are now
 * pointing hundreds of messages earlier in the conversation. Which is the
 * report: click an image, close it, and the chat has scrolled way up.
 *
 * `useLiveEventArrive` cannot cover it — it is gated on `data.liveEvent`, and
 * backfill is by definition not live.
 *
 * One `+1` per event rather than a count-difference at the end: the events
 * arrive one at a time and this has to hold after each, and React batches the
 * updates anyway. Prepends into a timeline this view is not rendering (the
 * reader is parked on a permalink in an older, unlinked timeline) shift nothing
 * and are ignored.
 */
const useBackfillArrive = (
  room: Room,
  linkedTimelines: EventTimeline[],
  ownPaginationRef: MutableRefObject<boolean>,
  onPrepend: () => void,
) => {
  const linkedRef = useRef(linkedTimelines);
  linkedRef.current = linkedTimelines;

  useEffect(() => {
    const handleTimelineEvent: EventTimelineSetHandlerMap[RoomEvent.Timeline] = (
      mEvent,
      eventRoom,
      toStartOfTimeline,
      removed,
      data,
    ) => {
      if (eventRoom?.roomId !== room.roomId) return;
      if (!toStartOfTimeline || data.liveEvent) return;
      if (ownPaginationRef.current) return;
      if (data.timeline && !linkedRef.current.includes(data.timeline)) return;
      onPrepend();
    };

    room.on(RoomEvent.Timeline, handleTimelineEvent);
    return () => {
      room.removeListener(RoomEvent.Timeline, handleTimelineEvent);
    };
  }, [room, ownPaginationRef, onPrepend]);
};

const useLiveEventArrive = (room: Room, onArrive: (mEvent: MatrixEvent) => void) => {
  useEffect(() => {
    const handleTimelineEvent: EventTimelineSetHandlerMap[RoomEvent.Timeline] = (
      mEvent,
      eventRoom,
      toStartOfTimeline,
      removed,
      data,
    ) => {
      if (eventRoom?.roomId !== room.roomId || !data.liveEvent) return;
      onArrive(mEvent);
    };
    const handleRedaction: RoomEventHandlerMap[RoomEvent.Redaction] = (mEvent, eventRoom) => {
      if (eventRoom?.roomId !== room.roomId) return;
      onArrive(mEvent);
    };

    room.on(RoomEvent.Timeline, handleTimelineEvent);
    room.on(RoomEvent.Redaction, handleRedaction);
    return () => {
      room.removeListener(RoomEvent.Timeline, handleTimelineEvent);
      room.removeListener(RoomEvent.Redaction, handleRedaction);
    };
  }, [room, onArrive]);
};

const useLiveTimelineRefresh = (room: Room, onRefresh: () => void) => {
  useEffect(() => {
    const handleTimelineRefresh: RoomEventHandlerMap[RoomEvent.TimelineRefresh] = (r) => {
      if (r.roomId !== room.roomId) return;
      onRefresh();
    };

    room.on(RoomEvent.TimelineRefresh, handleTimelineRefresh);
    return () => {
      room.removeListener(RoomEvent.TimelineRefresh, handleTimelineRefresh);
    };
  }, [room, onRefresh]);
};

/**
 * The server dropped a gap in this room's history, so the SDK threw away the
 * live timeline and started a new one. Everything this component holds now
 * points at a detached object and has to be re-seeded.
 *
 * **The bug this exists for: the room stops showing new messages.** A `/sync`
 * whose room timeline is `limited` — more events happened than the sync filter
 * will return, so the server sends a `prev_batch` gap instead of the events —
 * makes the SDK call `room.resetLiveTimeline()`, which replaces the live
 * `EventTimeline` with a brand new one (sync.ts, `if (limited)`). This
 * component's `timeline.linkedTimelines` still holds the OLD one, so
 * `liveTimelineLinked` goes false and every index in `range` addresses a
 * timeline nothing is being appended to any more. New messages land in the new
 * live timeline and are never rendered: the conversation sits there showing the
 * messages it had when the gap opened, growing a tail of loading placeholders,
 * and only a "Jump to Latest" (or leaving and re-entering the room) recovers
 * it. Nothing listened for the event that says this happened.
 *
 * **Why it reads as a mobile bug.** A limited timeline needs the client to have
 * missed more messages than the filter's limit, which a desktop client holding
 * an open `/sync` almost never does. Android suspends the WebView's JavaScript
 * whenever the activity is not resumed, so every trip through the background is
 * a disconnection, and coming back to a busy room is exactly the case the
 * server answers with a gap.
 *
 * Filtered to the timeline set this component actually renders: `Room`
 * re-emits `TimelineReset` from thread timeline sets and from filtered ones as
 * well as from the unfiltered set (room.js re-emits at four call sites), and a
 * thread's reset says nothing about the main timeline.
 */
const useLiveTimelineReset = (room: Room, onReset: () => void) => {
  useEffect(() => {
    const handleTimelineReset: RoomEventHandlerMap[RoomEvent.TimelineReset] = (r, timelineSet) => {
      if (r?.roomId !== room.roomId) return;
      if (timelineSet !== room.getUnfilteredTimelineSet()) return;
      onReset();
    };

    room.on(RoomEvent.TimelineReset, handleTimelineReset);
    return () => {
      room.removeListener(RoomEvent.TimelineReset, handleTimelineReset);
    };
  }, [room, onReset]);
};

/**
 * Fires when a local echo changes send status (SENDING -> SENT, or -> NOT_SENT).
 * The event object is mutated in place, so nothing else in the render path
 * notices; without this the failed-send bar would only appear on the next
 * unrelated re-render, which in a quiet room may be never.
 */
const useLocalEchoUpdated = (room: Room, onUpdate: () => void) => {
  useEffect(() => {
    const handleLocalEchoUpdated: RoomEventHandlerMap[RoomEvent.LocalEchoUpdated] = (
      mEvent,
      eventRoom,
    ) => {
      if (eventRoom?.roomId !== room.roomId) return;
      onUpdate();
    };

    room.on(RoomEvent.LocalEchoUpdated, handleLocalEchoUpdated);
    return () => {
      room.removeListener(RoomEvent.LocalEchoUpdated, handleLocalEchoUpdated);
    };
  }, [room, onUpdate]);
};

const getInitialTimeline = (room: Room) => {
  const linkedTimelines = getLinkedTimelines(getLiveTimeline(room));
  const evLength = getTimelinesEventsCount(linkedTimelines);
  return {
    linkedTimelines,
    range: {
      start: Math.max(evLength - PAGINATION_LIMIT, 0),
      end: evLength,
    },
  };
};

const getEmptyTimeline = () => ({
  range: { start: 0, end: 0 },
  linkedTimelines: [],
});

/**
 * Where the read marker is, for drawing it — not for deciding where to open.
 *
 * Opening a room used to scroll to this, and it is why a conversation could
 * open somewhere that looked arbitrary: the marker is wherever your read
 * receipt last got to, which is not the same thing as the last message you
 * looked at, and drifts further from it every time anything stops the receipt
 * advancing. A room now opens on the newest message, and this is only used to
 * draw the "new messages" divider and to offer Jump to Unread.
 *
 * Only while the room is unread. A read room still has a receipt, often on an
 * event followed by ones that cannot notify (reactions, state, a receipt the
 * server never echoed), and taking it then drew a stale divider, offered Jump
 * to Unread in a read room and, because the live-event path only marks read
 * while this is unset, stopped new arrivals being marked read at the bottom.
 */
const getRoomUnreadInfo = (room: Room) => {
  if (!roomHaveNotification(room) && !roomHaveUnread(room.client, room)) return undefined;
  const readUptoEventId = room.getEventReadUpTo(room.client.getUserId() ?? '');
  if (!readUptoEventId) return undefined;
  const evtTimeline = getEventTimeline(room, readUptoEventId);
  const latestTimeline = evtTimeline && getFirstLinkedTimeline(evtTimeline, Direction.Forward);
  return {
    readUptoEventId,
    inLiveTimeline: latestTimeline === room.getLiveTimeline(),
  };
};

export function RoomTimeline({
  room,
  eventId,
  roomInputRef,
  editor,
  openEventRef,
}: RoomTimelineProps) {
  const mx = useMatrixClient();
  const isBackdrop = useIsRoomBackdrop();
  const setChatEffect = useSetAtom(chatEffectAtom);
  const setThreadView = useSetAtom(threadViewAtom);
  const useAuthentication = useMediaAuthentication();
  // Two switches now, and the distinction is the point: `isPrivateReceipt`
  // (`hideReadReceipts`, or a space marked private) is about what this client
  // SENDS (it makes `markAsRead` send privately), while
  // `hideOthersReadReceipts` is about what the timeline SHOWS. They used to be
  // one flag, so choosing not to broadcast also blinded you to everyone else.
  const isPrivateReceipt = usePrivateReceipt();
  const [hideOthersReadReceipts] = useSetting(settingsAtom, 'hideOthersReadReceipts');
  const [messageLayout] = useSetting(settingsAtom, 'messageLayout');
  const [messageSpacing] = useSetting(settingsAtom, 'messageSpacing');
  const [roleNameColors] = useSetting(settingsAtom, 'roleNameColors');
  const ownNameColor = !roleNameColors;
  const direct = useIsDirectRoom();
  const [hideMembershipEvents] = useSetting(settingsAtom, 'hideMembershipEvents');
  const [hideNickAvatarEvents] = useSetting(settingsAtom, 'hideNickAvatarEvents');
  const [groupMembershipEvents] = useSetting(settingsAtom, 'groupMembershipEvents');
  const mediaAutoLoad = useMediaAutoLoad(room);
  const [urlPreview] = useSetting(settingsAtom, 'urlPreview');
  const [mathsEnabled] = useSetting(settingsAtom, 'renderMaths');
  const [renderBotKeyboards] = useSetting(settingsAtom, 'renderBotKeyboards');
  const renderMaths = useKatex(mathsEnabled);
  const [encUrlPreview] = useSetting(settingsAtom, 'encUrlPreview');
  const showUrlPreview = room.hasEncryptionStateEvent() ? encUrlPreview : urlPreview;
  const [linkPreviewGrouping] = useSetting(settingsAtom, 'linkPreviewGrouping');
  const [groupMediaRuns] = useSetting(settingsAtom, 'groupMediaRuns');
  const [readBundledUrlPreviews] = useSetting(settingsAtom, 'readBundledUrlPreviews');
  const [encUrlPreviewBundledOnly] = useSetting(settingsAtom, 'encUrlPreviewBundledOnly');
  const [autoEmbedHosts] = useSetting(settingsAtom, 'mediaAutoEmbedHosts');
  const policyMatcher = usePolicyMatcher();
  const groupLinkRuns = showUrlPreview && linkPreviewGrouping === LinkPreviewGrouping.Run;
  const [showHiddenEvents] = useSetting(settingsAtom, 'showHiddenEvents');
  const [threadRepliesInTimeline] = useSetting(settingsAtom, 'threadRepliesInTimeline');
  const [showDeveloperTools] = useSetting(settingsAtom, 'developerTools');
  const [scrollOnSend] = useSetting(settingsAtom, 'scrollOnSend');
  const scrollOnSendRef = useRef(scrollOnSend);
  scrollOnSendRef.current = scrollOnSend;

  const [hour24Clock] = useSetting(settingsAtom, 'hour24Clock');
  const [dateFormatString] = useSetting(settingsAtom, 'dateFormatString');

  const ignoredUsersList = useIgnoredUsers();
  const ignoredUsersSet = useMemo(() => new Set(ignoredUsersList), [ignoredUsersList]);

  const setReplyDraft = useSetAtom(roomIdToReplyDraftAtomFamily(room.roomId));
  const powerLevels = usePowerLevelsContext();
  const creators = useRoomCreators(room);

  const creatorsTag = useRoomCreatorsTag();
  const powerLevelTags = usePowerLevelTags(room, powerLevels);
  const getMemberPowerTag = useGetMemberPowerTag(room, creators, powerLevels);

  const theme = useTheme();
  const accessiblePowerTagColors = useAccessiblePowerTagColors(
    theme.kind,
    creatorsTag,
    powerLevelTags,
  );

  const permissions = useRoomPermissions(creators, powerLevels);

  const canRedact = permissions.action('redact', mx.getSafeUserId());
  const canDeleteOwn = permissions.event(MessageEvent.RoomRedaction, mx.getSafeUserId());
  // The same test the message rows' `canDelete` prop is built from, for the
  // Del key, which has to answer it for an event it finds on its own.
  const canDeleteEvent = useCallback(
    (mEvent: MatrixEvent) => canRedact || (canDeleteOwn && mEvent.getSender() === mx.getUserId()),
    [canRedact, canDeleteOwn, mx],
  );
  const canSendReaction = permissions.event(MessageEvent.Reaction, mx.getSafeUserId());
  const canPinEvent = permissions.stateEvent(StateEvent.RoomPinnedEvents, mx.getSafeUserId());
  const [editId, setEditId] = useState<string>();

  const roomToParents = useAtomValue(roomToParentsAtom);
  const { navigateRoom } = useRoomNavigate();
  const mentionClickHandler = useMentionClickHandler(room.roomId);
  const spoilerClickHandler = useSpoilerClickHandler();

  const imagePackRooms: Room[] = useImagePackRooms(room.roomId, roomToParents);

  const [unreadInfo, setUnreadInfo] = useState(() => getRoomUnreadInfo(room));
  const readUptoEventIdRef = useRef<string | undefined>(undefined);
  if (unreadInfo) {
    readUptoEventIdRef.current = unreadInfo.readUptoEventId;
  }

  const atBottomAnchorRef = useRef<HTMLElement>(null);
  const [atBottom, setAtBottom] = useState<boolean>(true);
  // Deliberately NOT mirroring `atBottom`. That state is set through a 1s
  // debounce (it drives the jump-to-bottom button, which should not flicker on
  // a stray wheel event), so a ref tracking it answered "are we pinned to the
  // bottom?" with a value up to a second stale — long enough for an arriving
  // message to scroll away from a user who had not moved. This ref is updated
  // straight from the intersection observer instead, so every auto-scroll
  // decision reads the current truth while the button keeps its debounce.
  // A room opened at a linked message is not at the bottom, though nothing is
  // drawn yet for the observer to say so.
  const atBottomRef = useRef(!eventId);

  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollToBottomRef = useRef({
    count: 0,
    smooth: true,
  });

  // Expose the active timeline's scroll container to the global keybind
  // layer so PageUp/PageDown/etc. can scroll the current room without
  // plumbing a context down the tree. Unregister on unmount so a stale
  // detached node never receives scroll commands.
  useEffect(() => {
    setActiveTimelineScrollContainer(scrollRef.current);
    return () => setActiveTimelineScrollContainer(null);
  }, []);

  const [focusItem, setFocusItem] = useState<
    | {
        eventId: string;
        index: number;
        scrollTo: boolean;
        highlight: boolean;
      }
    | undefined
  >();
  const alive = useAlive();

  /**
   * Open/closed state of collapsed membership runs, per event id.
   *
   * A run has no identity of its own — it is recomputed from the rendered range
   * on every pass — so the choice is recorded against every event in it, and a
   * run is open if any of its events says so. Keying on the first event alone
   * would drop the choice as soon as backfill added an older membership event
   * in front of the run, and an open group snapping shut under the reader is
   * exactly the kind of layout jump this timeline works hard to avoid.
   *
   * A ref plus a version counter rather than state holding the Map: the render
   * pass also records runs it opened on its own (see `autoOpenedRuns`), and
   * that must not cost a second render. Session-only by design.
   */
  const runExpansionRef = useRef(new Map<string, boolean>());
  const [, setRunExpansionVersion] = useState(0);
  // The focus whose run has already been opened for it. Opening happens once
  // per jump; after that the recorded state rules, so a reader who collapses
  // the run again while the highlight is still pulsing is not overruled.
  const runOpenedForFocusRef = useRef<typeof focusItem>(undefined);
  const handleToggleMembershipRun = useCallback((eventIds: string[], expanded: boolean) => {
    eventIds.forEach((id) => runExpansionRef.current.set(id, expanded));
    setRunExpansionVersion((version) => version + 1);
  }, []);

  const linkifyOpts = useMemo<LinkifyOpts>(
    () => ({
      ...LINKIFY_OPTS,
      render: factoryRenderLinkifyWithMention((href) =>
        renderMatrixMention(mx, room.roomId, href, makeMentionCustomProps(mentionClickHandler)),
      ),
    }),
    [mx, room, mentionClickHandler],
  );
  const htmlReactParserOptions = useMemo<HTMLReactParserOptions>(
    () =>
      getReactCustomHtmlParser(mx, room.roomId, {
        linkifyOpts,
        useAuthentication,
        handleSpoilerClick: spoilerClickHandler,
        handleMentionClick: mentionClickHandler,
        renderMaths,
        mediaPreviews: mediaAutoLoad,
      }),
    [
      mx,
      room,
      linkifyOpts,
      spoilerClickHandler,
      mentionClickHandler,
      useAuthentication,
      renderMaths,
      mediaAutoLoad,
    ],
  );
  // Maps stay off unless the viewer turned them on AND a tile style exists,
  // so a location message from someone else can never make this client fetch
  // tiles unprompted.
  const mapStyleUrl = useMapStyleUrl();
  const mapsEnabled = useMapsEnabled();
  const renderLocationMap = useCallback(
    (position: { latitude: string; longitude: string }) => {
      if (!mapsEnabled || !mapStyleUrl) return null;
      const latitude = Number(position.latitude);
      const longitude = Number(position.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
      return (
        <div style={{ width: '100%', maxWidth: toRem(400) }}>
          <MapView
            styleUrl={mapStyleUrl}
            pins={[{ latitude, longitude }]}
            height="180px"
            interactive={false}
          />
        </div>
      );
    },
    [mapsEnabled, mapStyleUrl],
  );

  const [timeline, setTimeline] = useState<Timeline>(() =>
    eventId ? getEmptyTimeline() : getInitialTimeline(room),
  );
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const eventsLength = getTimelinesEventsCount(timeline.linkedTimelines);

  const liveTimelineLinked =
    timeline.linkedTimelines[timeline.linkedTimelines.length - 1] === getLiveTimeline(room);
  // Read by the reset handler, which runs once the room's live timeline is
  // already another one.
  const showsLiveTimelineRef = useRef(liveTimelineLinked);
  showsLiveTimelineRef.current = liveTimelineLinked;
  const canPaginateBack = Boolean(
    timeline.linkedTimelines[0]?.getPaginationToken(Direction.Backward),
  );
  // The chain whose backward pagination stalled; the notice shows only while
  // that chain is still the top of the view, so any jump clears it.
  const [stalledTimeline, setStalledTimeline] = useState<EventTimeline>();
  const paginationStalled = !!stalledTimeline && stalledTimeline === timeline.linkedTimelines[0];
  const rangeAtStart = timeline.range.start === 0;
  const rangeAtEnd = timeline.range.end === eventsLength;
  const atLiveEndRef = useRef(liveTimelineLinked && rangeAtEnd);
  atLiveEndRef.current = liveTimelineLinked && rangeAtEnd;

  // True only while this component's own `/messages` is in flight — see
  // `useBackfillArrive`, which uses it to ignore the backfill we caused.
  const ownPaginationRef = useRef(false);
  const [handleTimelinePagination, clearPaginationStall] = useTimelinePagination(
    mx,
    timeline,
    setTimeline,
    PAGINATION_LIMIT,
    ownPaginationRef,
    useCallback((t: EventTimeline) => setStalledTimeline(t), []),
  );

  // History paginated in by the media scan or in-room search moves every
  // rendered event further down the index space `range` is expressed in.
  useBackfillArrive(
    room,
    timeline.linkedTimelines,
    ownPaginationRef,
    useCallback(() => {
      setTimeline((ct) => ({
        ...ct,
        range: {
          start: ct.range.start + 1,
          end: ct.range.end + 1,
        },
      }));
    }, []),
  );

  const getScrollElement = useCallback(() => scrollRef.current, []);

  const { getItems, scrollToItem, scrollToElement, observeBackAnchor, observeFrontAnchor } =
    useVirtualPaginator({
      count: eventsLength,
      limit: PAGINATION_LIMIT,
      range: timeline.range,
      onRangeChange: useCallback((r) => setTimeline((cs) => ({ ...cs, range: r })), []),
      getScrollElement,
      getItemElement: useCallback((index: number) => {
        const row = scrollRef.current?.querySelector<HTMLElement>(`[data-message-item="${index}"]`);
        if (row) return row;
        // A picture in a grid is found as the row around it: positions are measured against the
        // scroller, and a tile's are not.
        const runs = scrollRef.current?.querySelectorAll<HTMLElement>(MEDIA_RUN_ROW) ?? [];
        return Array.from(runs).find(
          (run) => index >= Number(run.dataset.messageItem) && index <= lastItemOf(run),
        );
      }, []),
      growsWithRange: isMediaRunRow,
      onEnd: handleTimelinePagination,
    });

  // A message grows after it is rendered — a link becomes a preview card, an
  // edit or a reaction arrives — and when it is above the viewport, everything
  // below it slides. See `useScrollContentAnchor`: this pins the message the
  // reader is looking at through those changes.
  //
  // Passed `true` rather than `!atBottom` deliberately. Following the live end
  // is the one case where growth *should* move the view, but `atBottom` is set
  // through a 1s debounce (it drives the jump-to-bottom button), so it reports
  // "at the bottom" for up to a second after the reader has scrolled up — which
  // is exactly the second in which the previews for the messages they just
  // scrolled onto arrive. The hook measures the distance to the bottom itself,
  // at the moment of each resize, against the same FOLLOW_LIVE_END_PX this
  // component follows the end by; there is nothing for a flag to add.
  const getContentElement = useCallback(
    () => (scrollRef.current?.firstElementChild as HTMLElement) ?? null,
    [],
  );
  useScrollContentAnchor(
    getScrollElement,
    getContentElement,
    '[data-message-item]',
    true,
    timeline.range,
    FOLLOW_LIVE_END_PX,
  );

  // Keeps a jumped-to event centred until the timeline settles or the reader
  // takes over; see `useScrollTargetHold` for what moves it otherwise. Held by
  // event id, not item index: backward pagination renumbers every item.
  const { hold: holdScrollTarget, reassert: reassertScrollTarget } =
    useScrollTargetHold(getContentElement);
  const holdEventInView = useCallback(
    (evtId: string) =>
      holdScrollTarget(() => {
        const evtTimeline = getEventTimeline(room, evtId);
        const index =
          evtTimeline &&
          getEventIdAbsoluteIndex(timelineRef.current.linkedTimelines, evtTimeline, evtId);
        if (typeof index !== 'number') {
          return;
        }
        scrollToItem(index, { behavior: 'instant', align: 'center' });
        // That is the grid as a whole for a picture in one, and it can be taller than the screen.
        scrollRef.current
          ?.querySelector(`${MEDIA_RUN_ROW} [data-message-id="${CSS.escape(evtId)}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }),
    [room, holdScrollTarget, scrollToItem],
  );

  // Declared after `useVirtualPaginator`, so this runs after its scroll restore
  // for the same range change — the restore is what cuts a smooth jump short.
  useLayoutEffect(() => {
    reassertScrollTarget();
  }, [timeline.range, reassertScrollTarget]);

  const loadEventTimeline = useEventTimelineLoader(
    mx,
    room,
    useCallback(
      (evtId, lTimelines, evtAbsIndex) => {
        if (!alive()) return;
        const evLength = getTimelinesEventsCount(lTimelines);

        holdEventInView(evtId);
        setFocusItem({
          eventId: evtId,
          index: evtAbsIndex,
          scrollTo: true,
          highlight: evtId !== readUptoEventIdRef.current,
        });
        setTimeline({
          linkedTimelines: lTimelines,
          range: {
            start: Math.max(evtAbsIndex - PAGINATION_LIMIT, 0),
            end: Math.min(evtAbsIndex + PAGINATION_LIMIT, evLength),
          },
        });
      },
      [alive, holdEventInView],
    ),
    useCallback(() => {
      if (!alive()) return;
      setTimeline(getInitialTimeline(room));
      scrollToBottomRef.current.count += 1;
      scrollToBottomRef.current.smooth = false;
    }, [alive, room]),
  );

  useLiveEventArrive(
    room,
    useCallback(
      (mEvt: MatrixEvent) => {
        // Effects fire on arrival only, and only for the room you are looking
        // at — replaying every 🎉 in the backlog when you scroll up, or firing
        // for a room in the background, would be a nuisance rather than a
        // flourish. `data.liveEvent` is already enforced by useLiveEventArrive.
        if (!isBackdrop && mEvt.getType() === EventType.RoomMessage && !mEvt.isRedacted()) {
          const content = mEvt.getContent();
          const effect =
            effectForMsgType(content.msgtype) ??
            (typeof content.body === 'string' ? effectForBody(content.body) : undefined);
          if (effect) {
            setChatEffect({ name: effect, key: Date.now() });
          }
        }

        // if user is at bottom of timeline
        // keep paginating timeline and conditionally mark as read
        // otherwise we update timeline without paginating
        // so timeline can be updated with evt like: edits, reactions etc
        if (atBottomRef.current) {
          if (
            !isBackdrop &&
            isUserActive() &&
            (!unreadInfo || mEvt.getSender() === mx.getUserId())
          ) {
            // Check if the document is in focus (user is actively viewing the app),
            // and either there are no unread messages or the latest message is from the current user.
            // If either condition is met, trigger the markAsRead function to send a read receipt.
            requestAnimationFrame(() =>
              markAsRead(mx, mEvt.getRoomId()!, isPrivateReceipt(mEvt.getRoomId()!), {
                auto: true,
              }),
            );
          }

          if (!isUserActive() && !unreadInfo) {
            setUnreadInfo(getRoomUnreadInfo(room));
          }

          // Only scroll for events that add a new visible row. Reactions/edits/
          // redactions still advance the range (they exist in the underlying
          // timeline) but must not move the viewport.
          if (isLiveDisplayEvent(mEvt)) {
            scrollToBottomRef.current.count += 1;
            // Smooth only when the animation will actually run and is worth
            // watching. An unfocused window throttles scroll animations, which
            // leaves the view stranded part-way down and reads as the timeline
            // refusing to follow; your own message should feel immediate.
            scrollToBottomRef.current.smooth =
              document.hasFocus() && mEvt.getSender() !== mx.getUserId();
          }

          // `range` indexes into the concatenation of `linkedTimelines`, so it
          // must never run past how many events are actually in there. Two
          // things reach this callback WITHOUT adding an event to the timeline
          // this view renders, and each of them pushed `range.end` one past the
          // count and left it there:
          //
          //  - `RoomEvent.Redaction`, which the SDK emits *in addition to*
          //    adding the `m.room.redaction` event to the timeline (room.ts,
          //    `tryApplyRedaction`: "we continue to add the redaction event to
          //    the timeline at the end of this function"). One redaction
          //    therefore arrives here twice — once as itself, once as the
          //    notice — and advanced the range by two for one new event.
          //  - a live event in a timeline set this view is not rendering.
          //    `Room` re-emits `RoomEvent.Timeline` from every set it owns, not
          //    just the unfiltered one walked here, and keeps emitting from the
          //    OLD live timeline after `resetLiveTimeline` until the re-seed in
          //    `useLiveTimelineReset` lands.
          //
          // A `range.end` past the count is not a cosmetic off-by-one. It makes
          // `rangeAtEnd` false, and that one flag renders the loading
          // placeholder rows *under* the newest message, clears `atLiveEndRef`
          // — which every stay-at-the-bottom correction in this file is gated
          // on — and stops the bottom anchor ever setting `atBottomRef` true
          // again. The conversation is left sitting a few rows above the live
          // end with nothing willing to put it back, until the forward
          // paginator happens to heal the range. Clamping prevents that and
          // repairs a range that is already past the end.
          setTimeline((ct) => {
            const ctEventsLength = getTimelinesEventsCount(ct.linkedTimelines);
            const end = Math.min(ct.range.end + 1, ctEventsLength);
            // Nothing was added to what we render. Still re-render — a
            // redaction has to repaint the message it redacted — but do not
            // drop a message off the top of the range to pay for it.
            if (end === ct.range.end) return { ...ct };
            return {
              ...ct,
              range: {
                start: ct.range.start + 1,
                end,
              },
            };
          });
          return;
        }
        // User is scrolled up. If they just sent a message themselves and the
        // "scroll on send" setting is on, jump back to the live edge so their
        // own message comes into view — mirrors handleJumpToLatest. Other
        // people's messages must NOT yank the viewport, so this is gated on the
        // sender being us.
        if (
          scrollOnSendRef.current &&
          mEvt.getSender() === mx.getUserId() &&
          isLiveDisplayEvent(mEvt)
        ) {
          setTimeline(getInitialTimeline(room));
          scrollToBottomRef.current.count += 1;
          scrollToBottomRef.current.smooth = false;
          if (!isBackdrop && isUserActive()) {
            requestAnimationFrame(() =>
              markAsRead(mx, mEvt.getRoomId()!, isPrivateReceipt(mEvt.getRoomId()!), {
                auto: true,
              }),
            );
          }
          return;
        }
        setTimeline((ct) => ({ ...ct }));
        if (!unreadInfo) {
          setUnreadInfo(getRoomUnreadInfo(room));
        }
      },
      [mx, room, unreadInfo, isPrivateReceipt, isBackdrop, setChatEffect],
    ),
  );

  const handleOpenEvent = useCallback(
    async (
      evtId: string,
      highlight = true,
      onScroll: ((scrolled: boolean) => void) | undefined = undefined,
    ) => {
      const evtTimeline = getEventTimeline(room, evtId);
      const absoluteIndex =
        evtTimeline && getEventIdAbsoluteIndex(timeline.linkedTimelines, evtTimeline, evtId);

      if (typeof absoluteIndex === 'number') {
        const scrolled = scrollToItem(absoluteIndex, {
          behavior: 'smooth',
          align: 'center',
          stopInView: true,
        });
        if (onScroll) onScroll(scrolled);
        // Not when it was already in view: `stopInView` left the view alone on
        // purpose, and holding would centre it on the next resize.
        if (scrolled) {
          holdEventInView(evtId);
        }
        setFocusItem({
          eventId: evtId,
          index: absoluteIndex,
          scrollTo: false,
          highlight,
        });
      } else {
        setTimeline(getEmptyTimeline());
        loadEventTimeline(evtId);
      }
    },
    [room, timeline, scrollToItem, loadEventTimeline, holdEventInView],
  );

  useEffect(() => {
    if (!openEventRef) {
      return undefined;
    }
    const ref = openEventRef;
    ref.current = (evtId) => {
      handleOpenEvent(evtId);
    };
    return () => {
      ref.current = undefined;
    };
  }, [openEventRef, handleOpenEvent]);

  useLiveTimelineRefresh(
    room,
    useCallback(() => {
      if (liveTimelineLinked) {
        setTimeline(getInitialTimeline(room));
      }
    }, [room, liveTimelineLinked]),
  );

  // The first reaction (or edit) on a message in an E2EE room decrypts after its timeline
  // event; re-render once it is aggregated.
  useDecryptedRelation(
    room,
    useCallback(() => setTimeline((ct) => ({ ...ct })), []),
  );

  useDecryptedRunContent(
    room,
    useCallback(
      (content: IContent) =>
        (groupLinkRuns && typeof content.body === 'string' && /https?:/.test(content.body)) ||
        (groupMediaRuns && isTileContent(content)),
      [groupLinkRuns, groupMediaRuns],
    ),
    useCallback(() => setTimeline((ct) => ({ ...ct })), []),
  );

  // See `useLiveTimelineReset`. What was live is detached from the room and will
  // never receive another event, so a view of it is seeded again:
  //
  //   the view                               after the reset
  //   at the live end                        the new live end
  //   at a linked message in what was live   that message, loaded again
  //   scrolled up in what was live           the new live end; the events being
  //                                          read are no longer in its chain
  //   another timeline, or still loading     left alone
  //
  // The last is a link opened as the app starts: the room is drawn from the
  // cache, and the first sync, which often reports a gap, comes after the linked
  // message or while it is being fetched.
  useLiveTimelineReset(
    room,
    useCallback(() => {
      if (!showsLiveTimelineRef.current) {
        return;
      }
      if (eventId && !atBottomRef.current) {
        setTimeline(getEmptyTimeline());
        loadEventTimeline(eventId);
        return;
      }
      setTimeline(getInitialTimeline(room));
      if (atBottomRef.current) {
        scrollToBottomRef.current.count += 1;
        scrollToBottomRef.current.smooth = false;
      }
    }, [room, eventId, loadEventTimeline]),
  );

  useLocalEchoUpdated(
    room,
    useCallback(() => {
      setTimeline((ct) => ({ ...ct }));
    }, []),
  );

  // Stay at bottom when the timeline's own content resizes. The composer
  // observer below catches the editor growing; this catches everything that
  // settles *after* layout — images and video getting their intrinsic size, a
  // link preview arriving, a pane divider being dragged. Each of those grows
  // the content under a user who was pinned to the bottom, pushing the newest
  // message off-screen without them touching the scroll.
  //
  // "Was the reader pinned to the bottom *before* this resize?" is answered by
  // measuring, not by reading `atBottomRef`. Two reasons, both of which showed
  // up as a room opening scrolled up:
  //
  //  1. `atBottomRef` is written by the intersection observer below, and the
  //     growth is what pushes the anchor out of view — so the growth itself
  //     flips the flag to false, and nothing sets it back until the user
  //     scrolls down. One late-loading image and the room stays parked above
  //     the live end with a "Jump to Latest" chip.
  //  2. This observer used to skip its first delivery as "the initial mounting
  //     call". Anything that grew the content between `observe()` and that
  //     first delivery — a cached image decoding, an embed card rendering in a
  //     mount effect — arrived *in* the skipped callback and was swallowed.
  //     Measured in Chromium against a copy of this setup: content grown in the
  //     same tick as the observers were wired left the view 400px above the
  //     bottom, permanently, with the intersection observer latching
  //     `atBottom = false` right behind it.
  //
  // Growth above the viewport moves neither `scrollTop` nor `clientHeight`
  // (`overflow-anchor: none` is on the scroller, so the engine does not correct
  // it either), so the distance from the bottom *before* the resize is exactly
  // the distance recomputed with the previously observed metrics. That reading
  // needs no scroll events, no debounce and no flag: a reader who had scrolled
  // up measures as scrolled up, and a jump to the unread marker or a focused
  // message measures as what it is.
  const followMetricsRef = useRef({ scrollHeight: 0, clientHeight: 0 });

  /**
   * Take the "before" reading `keepFollowingLiveEnd` will measure the next
   * resize against.
   *
   * **Every programmatic scroll has to do this, and only two of them did.**
   * The reading is a pair of heights, and the verdict is computed by putting
   * the *current* `scrollTop` into them. That only means anything while the
   * heights and the scroll position describe the same layout. A scroll this
   * component performs itself moves `scrollTop` without touching the heights,
   * so until the next reading every resize judges the reader's position from a
   * layout that has been left behind.
   *
   * **Jump to Latest is the worst case, because it also replaces the rendered
   * range.** `handleJumpToLatest` re-seeds the timeline from the live end, so
   * the recorded `scrollHeight` belongs to a different set of messages
   * entirely — commonly a shorter one, which makes `distanceBefore` negative,
   * which the check below reads as a paginator restore and discards. The
   * fallback is `distanceNow`, and `distanceNow` is whatever the pictures and
   * embeds in the newly rendered range have grown by since the jump. One image
   * settling past `FOLLOW_LIVE_END_PX` is enough to decide the reader had
   * scrolled up, after which nothing puts them back: the button lands short of
   * the newest message and the only way down is to scroll by hand. The same
   * staleness is behind a room opening away from where it was sent, and a jump
   * to a permalink or a notification drifting once the pictures around it load.
   */
  const recordFollowMetrics = useCallback(() => {
    const scrollElement = getScrollElement();
    if (!scrollElement) return;
    followMetricsRef.current = {
      scrollHeight: scrollElement.scrollHeight,
      clientHeight: scrollElement.clientHeight,
    };
  }, [getScrollElement]);

  const keepFollowingLiveEnd = useCallback(() => {
    const scrollElement = getScrollElement();
    if (!scrollElement) return;
    const { scrollTop } = scrollElement;
    const before = followMetricsRef.current;
    const distanceBefore = before.scrollHeight - scrollTop - before.clientHeight;
    const distanceNow = scrollElement.scrollHeight - scrollTop - scrollElement.clientHeight;
    followMetricsRef.current = {
      scrollHeight: scrollElement.scrollHeight,
      clientHeight: scrollElement.clientHeight,
    };
    // A negative `distanceBefore` means `scrollTop` is past where the bottom
    // used to be, which plain growth cannot do — only a programmatic restore
    // can, and the paginator does exactly that when it swaps the rendered range
    // and re-anchors the view. Reading that as "was at the bottom" would drag a
    // reader who is 80 messages up down to the live end every time the range
    // moved. `distanceNow` is the honest fallback: it covers a shrink, where
    // content removed under a reader already at the bottom leaves
    // `distanceBefore` looking like a scroll-up.
    const following =
      (distanceBefore >= 0 && distanceBefore <= FOLLOW_LIVE_END_PX) ||
      distanceNow <= FOLLOW_LIVE_END_PX;
    if (!following || !atLiveEndRef.current) return;
    scrollToBottom(scrollElement);
    recordFollowMetrics();
    // The view is at the live end by construction now, so record it rather than
    // waiting for the intersection observer to say so next frame: an event
    // arriving in between reads this ref synchronously to decide whether to
    // follow, and a stale `false` there is what strands a room off the bottom.
    atBottomRef.current = true;
  }, [getScrollElement, recordFollowMetrics]);

  useResizeObserver(
    keepFollowingLiveEnd,
    useCallback(() => getScrollElement()?.firstElementChild ?? null, [getScrollElement]),
  );

  // Stay at bottom when room editor resize
  useResizeObserver(
    useCallback(
      (entries) => {
        if (!roomInputRef.current) return;
        const editorBaseEntry = getResizeObserverEntry(roomInputRef.current, entries);
        if (!editorBaseEntry) return;
        // Same measurement as above: the composer growing shrinks the
        // scroller's `clientHeight` without touching `scrollTop`, so the
        // pre-resize distance is the one computed from the recorded metrics.
        keepFollowingLiveEnd();
      },
      [roomInputRef, keepFollowingLiveEnd],
    ),
    useCallback(() => roomInputRef.current, [roomInputRef]),
  );

  // Stay at the bottom when the SCROLLER itself changes height.
  //
  // The two observers above cover the content growing and the composer growing.
  // Neither sees the viewport shrinking under the timeline, which is the common
  // case on a phone: the on-screen keyboard. The page is laid out in `100dvh`
  // with `interactive-widget=resizes-content` (see `useKeyboardInset`), so
  // raising the keyboard shortens the whole layout — the scroller loses a few
  // hundred pixels of `clientHeight` while its content keeps exactly the height
  // it had, so nothing the content observer watches changes and nothing put the
  // reader back on the live end. `scrollTop` is untouched, so the newest
  // messages are now below the fold, the bottom anchor stops intersecting, and
  // `atBottomRef` latches false — after which arriving events stop advancing
  // the rendered range at all (see `useLiveEventArrive`) and the conversation
  // quietly stops updating. Closing the keyboard does not undo it, because
  // nothing re-advances a range that fell behind.
  //
  // `keepFollowingLiveEnd` answers "was the reader at the bottom BEFORE this?"
  // from the metrics it recorded last time, so a shrink is judged against the
  // pre-shrink `clientHeight` and a reader who had genuinely scrolled up is
  // left alone. Firing twice in a frame (the composer growing resizes both it
  // and the scroller) is harmless: the second call measures against what the
  // first just recorded and reaches the same verdict.
  useResizeObserver(keepFollowingLiveEnd, getScrollElement);

  /**
   * Leaving the room ends the "I marked this unread while sitting in it"
   * suppression.
   *
   * Coming back is itself the act of reading the room, so the next visit must
   * be free to report it read normally. Without this the flag would survive
   * every later visit and the room would look permanently unread.
   */
  useEffect(
    () => () => {
      releaseAutoMarkAsRead(room.roomId);
    },
    [room.roomId],
  );

  const tryAutoMarkAsRead = useCallback(() => {
    // A backdrop room is mounted behind the room list purely so a swipe has
    // something to uncover. Reporting it read would clear an unread badge the
    // user never looked at.
    if (isBackdrop) return;
    const readUptoEventId = readUptoEventIdRef.current;
    if (!readUptoEventId) {
      requestAnimationFrame(() =>
        markAsRead(mx, room.roomId, isPrivateReceipt(room.roomId), { auto: true }),
      );
      return;
    }
    const evtTimeline = getEventTimeline(room, readUptoEventId);
    const latestTimeline = evtTimeline && getFirstLinkedTimeline(evtTimeline, Direction.Forward);
    if (latestTimeline === room.getLiveTimeline()) {
      requestAnimationFrame(() =>
        markAsRead(mx, room.roomId, isPrivateReceipt(room.roomId), { auto: true }),
      );
    }
  }, [mx, room, isPrivateReceipt, isBackdrop]);

  const debounceSetAtBottom = useDebounce(
    useCallback((entry: IntersectionObserverEntry) => {
      if (!entry.isIntersecting) setAtBottom(false);
    }, []),
    { wait: 1000 },
  );
  useIntersectionObserver(
    useCallback(
      (entries) => {
        const target = atBottomAnchorRef.current;
        if (!target) return;
        const targetEntry = getIntersectionObserverEntry(target, entries);
        if (targetEntry) {
          if (!targetEntry.isIntersecting) atBottomRef.current = false;
          debounceSetAtBottom(targetEntry);
        }
        if (targetEntry?.isIntersecting && atLiveEndRef.current) {
          atBottomRef.current = true;
          setAtBottom(true);
          if (isUserActive()) {
            tryAutoMarkAsRead();
          }
        }
      },
      [debounceSetAtBottom, tryAutoMarkAsRead],
    ),
    useCallback(
      () => ({
        root: getScrollElement(),
        rootMargin: '100px',
      }),
      [getScrollElement],
    ),
    useCallback(() => atBottomAnchorRef.current, []),
  );

  useDocumentFocusChange(
    useCallback(
      (inFocus) => {
        if (inFocus) {
          if (!atBottomRef.current) return;
          if (unreadInfo?.inLiveTimeline) {
            handleOpenEvent(unreadInfo.readUptoEventId, false, (scrolled) => {
              // the unread event is already in view
              // so, try mark as read;
              if (!scrolled) {
                tryAutoMarkAsRead();
              }
            });
            return;
          }
          tryAutoMarkAsRead();
          return;
        }

        // Tabbing away while caught up drops the divider's anchor, so it is
        // recomputed from the last read when the window comes back. Without
        // this it stayed pinned wherever it was when the room was opened, and
        // "new messages" pointed at messages that had been read minutes ago —
        // the useless case, because the whole value of the line is telling you
        // where you got to before you looked away.
        if (atBottomRef.current && liveTimelineLinked) {
          readUptoEventIdRef.current = undefined;
          setUnreadInfo(undefined);
        }
      },
      [tryAutoMarkAsRead, unreadInfo, handleOpenEvent, liveTimelineLinked],
    ),
  );

  useEffect(() => {
    if (eventId) {
      atBottomRef.current = false;
      setTimeline(getEmptyTimeline());
      loadEventTimeline(eventId);
    }
  }, [eventId, loadEventTimeline]);

  // Scroll to bottom on initial timeline load
  useLayoutEffect(() => {
    const scrollEl = scrollRef.current;
    if (scrollEl) {
      scrollToBottom(scrollEl);
      // The baseline `keepFollowingLiveEnd` measures the first resize against.
      // Recorded here, at the live end, so growth that lands before the resize
      // observer's first delivery is still measured as "the reader was at the
      // bottom" rather than being taken for a scroll-up.
      recordFollowMetrics();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A room opens on the newest message. The scroll to the read marker that
  // used to run here is gone: the marker is wherever the read receipt last got
  // to, so a receipt that had stopped advancing — which is what a stale
  // `atLiveEndRef` does, since auto-mark-as-read is gated on it — opened the
  // room at a message from some arbitrary point in the past, with the rest of
  // the conversation already below it. The marker is still drawn where it
  // falls, and Jump to Unread still goes to it.

  // scroll to focused message
  useLayoutEffect(() => {
    if (focusItem && focusItem.scrollTo) {
      scrollToItem(focusItem.index, {
        behavior: 'instant',
        align: 'center',
        stopInView: true,
      });
      // Same as the unread marker: a permalink, a search result and the message
      // behind a desktop notification all land mid-conversation on purpose, and
      // the reading taken at whatever the view was doing before the jump would
      // let the first resize afterwards decide otherwise.
      recordFollowMetrics();
    }

    setTimeout(() => {
      if (!alive()) return;
      setFocusItem((currentItem) => {
        if (currentItem === focusItem) return undefined;
        return currentItem;
      });
    }, 2000);
  }, [alive, focusItem, scrollToItem, recordFollowMetrics]);

  // scroll to bottom of timeline
  const scrollToBottomCount = scrollToBottomRef.current.count;
  useLayoutEffect(() => {
    if (scrollToBottomCount > 0) {
      const scrollEl = scrollRef.current;
      if (scrollEl) {
        const smooth = scrollToBottomRef.current.smooth;
        scrollToBottom(scrollEl, smooth ? 'smooth' : 'instant');
        // Only for the instant scroll, which has already landed by the time
        // this returns. A smooth one is still animating, so the heights would
        // be paired with a `scrollTop` on its way down and the reading would be
        // a position the view never actually held. Smooth is used only for
        // somebody else's message arriving while the reader is already at the
        // bottom, where the existing reading is a message's height out at
        // worst — Jump to Latest, a re-seeded live timeline and the reader's
        // own message are all instant, and they are the jumps that land in a
        // rendered range the recorded heights know nothing about.
        if (!smooth) recordFollowMetrics();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollToBottomCount]);

  // The unread marker goes when our own read receipt lands, not when the room leaves the unread
  // list: a muted room is never in that list, so its marker vanished as soon as it was set.
  useEffect(() => {
    const handleReceipt: RoomEventHandlerMap[RoomEvent.Receipt] = (receiptEvent) => {
      const userId = mx.getUserId();
      if (userId && receiptIncludesUser(receiptEvent, userId)) {
        setUnreadInfo(undefined);
      }
    };
    room.on(RoomEvent.Receipt, handleReceipt);
    return () => {
      room.removeListener(RoomEvent.Receipt, handleReceipt);
    };
  }, [mx, room]);

  // scroll out of view msg editor in view.
  useEffect(() => {
    if (editId) {
      // `editId` is a server-assigned event id. An id containing `"` or `\`
      // would either terminate the attribute selector early (matching the wrong
      // node) or make `querySelector` throw a SyntaxError that takes the
      // timeline down with it. CSS.escape makes the value inert as a selector.
      const editMsgElement =
        (scrollRef.current?.querySelector(
          `[data-message-id="${CSS.escape(editId)}"]`,
        ) as HTMLElement) ?? undefined;
      if (editMsgElement) {
        scrollToElement(editMsgElement, {
          align: 'center',
          behavior: 'smooth',
          stopInView: true,
        });
      }
    }
  }, [scrollToElement, editId]);

  const handleJumpToLatest = () => {
    if (eventId) {
      navigateRoom(room.roomId, undefined, { replace: true });
    }
    // The live timeline comes back as the same objects, so a stall recorded on
    // it would otherwise block pagination for good.
    clearPaginationStall();
    setStalledTimeline(undefined);
    setTimeline(getInitialTimeline(room));
    scrollToBottomRef.current.count += 1;
    scrollToBottomRef.current.smooth = false;
  };

  const handleJumpToUnread = () => {
    if (unreadInfo?.readUptoEventId) {
      setTimeline(getEmptyTimeline());
      loadEventTimeline(unreadInfo.readUptoEventId);
    }
  };

  const handleMarkAsRead = () => {
    markAsRead(mx, room.roomId, isPrivateReceipt(room.roomId));
  };

  // `handleOpenEvent` is new with every event; through the ref the rows keep one handler.
  const handleOpenEventRef = useRef(handleOpenEvent);
  handleOpenEventRef.current = handleOpenEvent;
  const handleOpenReply: MouseEventHandler = useCallback(async (evt) => {
    const targetId = evt.currentTarget.getAttribute('data-event-id');
    if (!targetId) return;
    handleOpenEventRef.current(targetId);
  }, []);

  const handleUserClick = useUserProfileClick(room.roomId);
  // Names in state lines ("alice invited bob") open profiles the same way.
  const parseMemberEvent = useMemberEventParser(handleUserClick);
  const renderSenderName = (senderId: string, senderName?: string) => (
    <InlineUsername
      data-user-id={senderId}
      onClick={handleUserClick}
      onContextMenu={handleUserClick}
    >
      {senderName}
    </InlineUsername>
  );
  // Clicking a sender's name opens their profile, the same as clicking their
  // avatar, rather than inserting a mention into the composer. Mentioning is
  // still a keystroke away through composer autocomplete, and is also an action
  // on the profile card this now opens — whereas reading who someone is had no
  // other one-click route from the timeline.

  // A bot's `switch_inline_query_current_chat` button: put its query in the
  // composer and let the user decide whether to send it. Never sends by
  // itself — a button press must not put words in someone's mouth.
  const handleSwitchInline = useCallback(
    (query: string) => {
      editor.insertText(query);
      safeFocusEditor(editor);
      moveCursor(editor);
    },
    [editor],
  );

  const handleReplyClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (evt, startThread = false) => {
      const replyId = evt.currentTarget.getAttribute('data-event-id');
      if (!replyId) {
        console.warn('Button should have "data-event-id" attribute!');
        return;
      }
      const replyEvt = findRoomEventById(room, replyId);
      if (!replyEvt) return;
      const { body, formattedBody } = getReplyDraftBody(replyEvt, room.getUnfilteredTimelineSet());
      const { 'm.relates_to': relation } = startThread
        ? { 'm.relates_to': { rel_type: 'm.thread', event_id: replyId } }
        : replyEvt.getWireContent();
      const senderId = replyEvt.getSender();
      // No longer gated on a plain `body` being present: a poll, an extensible
      // event or anything else without one is still a message somebody can
      // want to reply to, and the old gate made that click do nothing at all.
      if (senderId) {
        setReplyDraft({
          userId: senderId,
          eventId: replyId,
          body,
          formattedBody,
          relation,
        });
        setTimeout(() => safeFocusEditor(editor), 100);
      }
    },
    [room, setReplyDraft, editor],
  );

  const handleReactionToggle = useCallback(
    (targetEventId: string, key: string, shortcode?: string) => {
      const relations = getEventReactions(room.getUnfilteredTimelineSet(), targetEventId);
      const allReactions = relations?.getSortedAnnotationsByKey() ?? [];
      const reactionKey = matchingReactionKey(allReactions, key, shortcode);
      const [, reactionsSet] = allReactions.find(([k]) => k === reactionKey) ?? [];
      const reactions = reactionsSet ? Array.from(reactionsSet) : [];
      const myReaction = reactions.find(factoryEventSentBy(mx.getUserId()!));

      if (myReaction && !!myReaction?.isRelation()) {
        redactEventOptimistically(mx, room, myReaction.getId()!).catch((err) => {
          console.warn('[timeline] removing a reaction failed', err);
        });
        return;
      }
      const rShortcode =
        shortcode ||
        (reactions.find(eventWithShortcode)?.getContent().shortcode as string | undefined);
      mx.sendEvent(
        room.roomId,
        MessageEvent.Reaction as any,
        getReactionContent(targetEventId, reactionKey, rShortcode),
      );
    },
    [mx, room],
  );
  const handleOpenThread = useCallback(
    (rootId: string) => {
      setThreadView({ roomId: room.roomId, rootId });
    },
    [room.roomId, setThreadView],
  );

  const handleEdit = useCallback(
    (editEvtId?: string) => {
      if (editEvtId) {
        setEditId(editEvtId);
        return;
      }
      setEditId(undefined);
      safeFocusEditor(editor);
    },
    [editor],
  );
  const { t } = useTranslation();

  const renderMatrixEvent = useMatrixEventRenderer<
    [string, MatrixEvent, number, EventTimelineSet, boolean, string]
  >(
    {
      [MessageEvent.RoomMessage]: (
        mEventId,
        mEvent,
        item,
        timelineSet,
        collapse,
        groupHeadEventId,
      ) => {
        const reactionRelations = getEventReactions(timelineSet, mEventId);
        const reactions = reactionRelations && reactionRelations.getSortedAnnotationsByKey();
        const hasReactions = reactions && reactions.length > 0;
        const { replyEventId, threadRootId } = mEvent;
        const highlighted = focusItem?.index === item && focusItem.highlight;

        const editedEvent = getEditedEvent(mEventId, mEvent, timelineSet);
        const rawContent = editedEvent?.getContent()['m.new_content'] ?? mEvent.getContent();
        /**
         * A redaction strips the content but does not always leave the flag
         * this client reads.
         *
         * `isRedacted()` is true when the SDK has the `redacted_because` on the
         * event — which it does when the redaction arrived in the same timeline.
         * A message redacted before this client ever saw it (a room joined
         * later, a gappy sync, sliding sync in particular) arrives as an
         * ordinary `m.room.message` with `content: {}` and no unsigned block,
         * so it fell through to the message renderer, which found no `msgtype`
         * and no `body` and drew "Unsupported message (no body)". Empty content
         * on a message event has exactly one cause, and it is this one.
         */
        const contentRedacted = Object.keys(mEvent.getContent() ?? {}).length === 0;
        // Buttons come from the latest edit, so a bot can swap or retire them.
        const botMarkup = renderBotKeyboards
          ? sanitizeReplyMarkup(rawContent[BotContentKey.ReplyMarkup])
          : null;
        const showBotKeyboard = botMarkup !== null && !mEvent.isRedacted();
        const profile = getPerMessageProfile(rawContent);
        const getContent = (() => {
          const content = botDisplayContent(rawContent, showBotKeyboard);
          return profile ? stripProfileFallback(content, profile) : content;
        }) as GetContentCallback;

        const senderId = mEvent.getSender() ?? '';
        const senderDisplayName =
          profile?.displayname ??
          getMemberDisplayName(room, senderId) ??
          getMxIdLocalPart(senderId) ??
          senderId;

        return (
          <Message
            key={mEvent.getId()}
            data-message-item={item}
            data-message-id={mEventId}
            room={room}
            mEvent={mEvent}
            messageSpacing={messageSpacing}
            messageLayout={messageLayout}
            collapse={collapse}
            groupHeadEventId={groupHeadEventId}
            highlight={highlighted}
            repliedToMe={
              !!replyEventId &&
              timelineSet.findEventById(replyEventId)?.getSender() === mx.getUserId()
            }
            edit={editId === mEventId}
            canDelete={canRedact || (canDeleteOwn && mEvent.getSender() === mx.getUserId())}
            canSendReaction={canSendReaction}
            canPinEvent={canPinEvent}
            imagePackRooms={imagePackRooms}
            relations={hasReactions ? reactionRelations : undefined}
            onUserClick={handleUserClick}
            onUsernameClick={handleUserClick}
            onReplyClick={handleReplyClick}
            onThreadClick={handleOpenThread}
            onReactionToggle={handleReactionToggle}
            onEditId={handleEdit}
            reply={
              replyEventId && (
                <Reply
                  room={room}
                  timelineSet={timelineSet}
                  replyEventId={replyEventId}
                  threadRootId={threadRootId}
                  onClick={handleOpenReply}
                  getMemberPowerTag={getMemberPowerTag}
                  accessibleTagColors={accessiblePowerTagColors}
                  ownNameColor={ownNameColor || direct}
                />
              )
            }
            reactions={
              <>
                {/* Buttons the sender attached to this message. Read through
                    `getContent`, so an edit that swaps the keyboard takes
                    effect — and `getLatestEdit` already discards edits from
                    anyone but the original sender. */}
                {showBotKeyboard && botMarkup && (
                  <BotKeyboard
                    room={room}
                    mEvent={mEvent}
                    markup={botMarkup}
                    onSwitchInline={handleSwitchInline}
                  />
                )}
                {/* A thread root is the entry point to its replies; without
                    this the thread is only reachable by scrolling past it. */}
                <ThreadSummary room={room} mEvent={mEvent} onClick={handleOpenThread} />
                {reactionRelations && (
                  <Reactions
                    style={{ marginTop: config.space.S200 }}
                    room={room}
                    relations={reactionRelations}
                    mEventId={mEventId}
                    canSendReaction={canSendReaction}
                    onReactionToggle={handleReactionToggle}
                  />
                )}
              </>
            }
            hideOthersReadReceipts={hideOthersReadReceipts}
            showDeveloperTools={showDeveloperTools}
            memberPowerTag={getMemberPowerTag(senderId)}
            accessibleTagColors={accessiblePowerTagColors}
            ownNameColor={ownNameColor || direct}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          >
            {mEvent.isRedacted() || contentRedacted ? (
              <RedactedContent reason={mEvent.getUnsigned().redacted_because?.content.reason} />
            ) : (
              <PolicyHiddenContent mEvent={mEvent}>
                <RenderMessageContent
                  displayName={senderDisplayName}
                  msgType={mEvent.getContent().msgtype ?? ''}
                  decryptionFailureCode={mEvent.decryptionFailureReason}
                  ts={mEvent.getTs()}
                  edited={!!editedEvent}
                  getContent={getContent}
                  mediaAutoLoad={mediaAutoLoad}
                  urlPreview={showUrlPreview}
                  encryptedRoom={room.hasEncryptionStateEvent()}
                  htmlReactParserOptions={htmlReactParserOptions}
                  linkifyOpts={linkifyOpts}
                  renderLocationMap={renderLocationMap}
                  outlineAttachment={messageLayout === MessageLayout.Bubble}
                  roomId={room.roomId}
                  eventId={mEventId}
                />
              </PolicyHiddenContent>
            )}
          </Message>
        );
      },
      [MessageEvent.RoomMessageEncrypted]: (
        mEventId,
        mEvent,
        item,
        timelineSet,
        collapse,
        groupHeadEventId,
      ) => {
        const reactionRelations = getEventReactions(timelineSet, mEventId);
        const reactions = reactionRelations && reactionRelations.getSortedAnnotationsByKey();
        const hasReactions = reactions && reactions.length > 0;
        const { replyEventId, threadRootId } = mEvent;
        const highlighted = focusItem?.index === item && focusItem.highlight;

        return (
          <Message
            key={mEvent.getId()}
            data-message-item={item}
            data-message-id={mEventId}
            room={room}
            mEvent={mEvent}
            messageSpacing={messageSpacing}
            messageLayout={messageLayout}
            collapse={collapse}
            groupHeadEventId={groupHeadEventId}
            highlight={highlighted}
            repliedToMe={
              !!replyEventId &&
              timelineSet.findEventById(replyEventId)?.getSender() === mx.getUserId()
            }
            edit={editId === mEventId}
            canDelete={canRedact || (canDeleteOwn && mEvent.getSender() === mx.getUserId())}
            canSendReaction={canSendReaction}
            canPinEvent={canPinEvent}
            imagePackRooms={imagePackRooms}
            relations={hasReactions ? reactionRelations : undefined}
            onUserClick={handleUserClick}
            onUsernameClick={handleUserClick}
            onReplyClick={handleReplyClick}
            onThreadClick={handleOpenThread}
            onReactionToggle={handleReactionToggle}
            onEditId={handleEdit}
            reply={
              replyEventId && (
                <Reply
                  room={room}
                  timelineSet={timelineSet}
                  replyEventId={replyEventId}
                  threadRootId={threadRootId}
                  onClick={handleOpenReply}
                  getMemberPowerTag={getMemberPowerTag}
                  accessibleTagColors={accessiblePowerTagColors}
                  ownNameColor={ownNameColor || direct}
                />
              )
            }
            reactions={
              reactionRelations && (
                <Reactions
                  style={{ marginTop: config.space.S200 }}
                  room={room}
                  relations={reactionRelations}
                  mEventId={mEventId}
                  canSendReaction={canSendReaction}
                  onReactionToggle={handleReactionToggle}
                />
              )
            }
            hideOthersReadReceipts={hideOthersReadReceipts}
            showDeveloperTools={showDeveloperTools}
            memberPowerTag={getMemberPowerTag(mEvent.getSender() ?? '')}
            accessibleTagColors={accessiblePowerTagColors}
            ownNameColor={ownNameColor || direct}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          >
            <PolicyHiddenContent mEvent={mEvent}>
              <EncryptedContent mEvent={mEvent}>
                {() => {
                  if (mEvent.isRedacted()) return <RedactedContent />;
                  if (mEvent.getType() === MessageEvent.Sticker)
                    return (
                      <MSticker
                        content={mEvent.getContent()}
                        renderImageContent={(props) => (
                          <ImageContent
                            {...props}
                            autoPlay={mediaAutoLoad}
                            renderImage={(p) => <Image {...p} loading="lazy" />}
                          />
                        )}
                      />
                    );
                  if (mEvent.getType() === MessageEvent.RoomMessage) {
                    const editedEvent = getEditedEvent(mEventId, mEvent, timelineSet);
                    const decryptedContent =
                      editedEvent?.getContent()['m.new_content'] ?? mEvent.getContent();
                    const profile = getPerMessageProfile(decryptedContent);
                    const getContent = (() =>
                      profile
                        ? stripProfileFallback(decryptedContent, profile)
                        : decryptedContent) as GetContentCallback;

                    const senderId = mEvent.getSender() ?? '';
                    const senderDisplayName =
                      profile?.displayname ??
                      getMemberDisplayName(room, senderId) ??
                      getMxIdLocalPart(senderId) ??
                      senderId;
                    return (
                      <RenderMessageContent
                        displayName={senderDisplayName}
                        msgType={mEvent.getContent().msgtype ?? ''}
                        decryptionFailureCode={mEvent.decryptionFailureReason}
                        ts={mEvent.getTs()}
                        edited={!!editedEvent}
                        getContent={getContent}
                        mediaAutoLoad={mediaAutoLoad}
                        urlPreview={showUrlPreview}
                        encryptedRoom={room.hasEncryptionStateEvent()}
                        htmlReactParserOptions={htmlReactParserOptions}
                        linkifyOpts={linkifyOpts}
                        renderLocationMap={renderLocationMap}
                        outlineAttachment={messageLayout === MessageLayout.Bubble}
                        roomId={room.roomId}
                        eventId={mEventId}
                      />
                    );
                  }
                  if (mEvent.getType() === MessageEvent.RoomMessageEncrypted)
                    return (
                      <Text>
                        <MessageNotDecryptedContent />
                      </Text>
                    );
                  return (
                    <Text>
                      <MessageUnsupportedContent />
                    </Text>
                  );
                }}
              </EncryptedContent>
            </PolicyHiddenContent>
          </Message>
        );
      },
      [MessageEvent.Sticker]: (mEventId, mEvent, item, timelineSet, collapse, groupHeadEventId) => {
        const reactionRelations = getEventReactions(timelineSet, mEventId);
        const reactions = reactionRelations && reactionRelations.getSortedAnnotationsByKey();
        const hasReactions = reactions && reactions.length > 0;
        const { replyEventId, threadRootId } = mEvent;
        const highlighted = focusItem?.index === item && focusItem.highlight;

        return (
          <Message
            key={mEvent.getId()}
            data-message-item={item}
            data-message-id={mEventId}
            room={room}
            mEvent={mEvent}
            messageSpacing={messageSpacing}
            messageLayout={messageLayout}
            collapse={collapse}
            groupHeadEventId={groupHeadEventId}
            highlight={highlighted}
            canDelete={canRedact || (canDeleteOwn && mEvent.getSender() === mx.getUserId())}
            canSendReaction={canSendReaction}
            canPinEvent={canPinEvent}
            imagePackRooms={imagePackRooms}
            relations={hasReactions ? reactionRelations : undefined}
            onUserClick={handleUserClick}
            onUsernameClick={handleUserClick}
            onReplyClick={handleReplyClick}
            onThreadClick={handleOpenThread}
            onReactionToggle={handleReactionToggle}
            reply={
              replyEventId && (
                <Reply
                  room={room}
                  timelineSet={timelineSet}
                  replyEventId={replyEventId}
                  threadRootId={threadRootId}
                  onClick={handleOpenReply}
                  getMemberPowerTag={getMemberPowerTag}
                  accessibleTagColors={accessiblePowerTagColors}
                  ownNameColor={ownNameColor || direct}
                />
              )
            }
            reactions={
              reactionRelations && (
                <Reactions
                  style={{ marginTop: config.space.S200 }}
                  room={room}
                  relations={reactionRelations}
                  mEventId={mEventId}
                  canSendReaction={canSendReaction}
                  onReactionToggle={handleReactionToggle}
                />
              )
            }
            hideOthersReadReceipts={hideOthersReadReceipts}
            showDeveloperTools={showDeveloperTools}
            memberPowerTag={getMemberPowerTag(mEvent.getSender() ?? '')}
            accessibleTagColors={accessiblePowerTagColors}
            ownNameColor={ownNameColor || direct}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          >
            {mEvent.isRedacted() || Object.keys(mEvent.getContent() ?? {}).length === 0 ? (
              <RedactedContent reason={mEvent.getUnsigned().redacted_because?.content.reason} />
            ) : (
              <PolicyHiddenContent mEvent={mEvent}>
                <MSticker
                  content={mEvent.getContent()}
                  renderImageContent={(props) => (
                    <ImageContent
                      {...props}
                      autoPlay={mediaAutoLoad}
                      renderImage={(p) => <Image {...p} loading="lazy" />}
                    />
                  )}
                />
              </PolicyHiddenContent>
            )}
          </Message>
        );
      },
      // Polls arrive under two type names: the stable one and the MSC3381
      // unstable one that every client still sends. Both must render, or a poll
      // from Element shows up as an empty gap in the timeline.
      ...Object.fromEntries(
        [M_POLL_START.name, M_POLL_START.altName].filter(Boolean).map((pollType) => [
          pollType as string,
          (
            mEventId: string,
            mEvent: MatrixEvent,
            item: number,
            timelineSet: EventTimelineSet,
            collapse: boolean,
            groupHeadEventId: string,
          ) => {
            const reactionRelations = getEventReactions(timelineSet, mEventId);
            const reactions = reactionRelations && reactionRelations.getSortedAnnotationsByKey();
            const hasReactions = reactions && reactions.length > 0;
            const highlighted = focusItem?.index === item && focusItem.highlight;
            const senderId = mEvent.getSender() ?? '';

            return (
              <Message
                key={mEvent.getId()}
                data-message-item={item}
                data-message-id={mEventId}
                room={room}
                mEvent={mEvent}
                messageSpacing={messageSpacing}
                messageLayout={messageLayout}
                collapse={collapse}
                groupHeadEventId={groupHeadEventId}
                highlight={highlighted}
                canDelete={canRedact || (canDeleteOwn && senderId === mx.getUserId())}
                canSendReaction={canSendReaction}
                canPinEvent={canPinEvent}
                imagePackRooms={imagePackRooms}
                relations={hasReactions ? reactionRelations : undefined}
                onUserClick={handleUserClick}
                onUsernameClick={handleUserClick}
                onReplyClick={handleReplyClick}
                onThreadClick={handleOpenThread}
                onReactionToggle={handleReactionToggle}
                reactions={
                  reactionRelations && (
                    <Reactions
                      style={{ marginTop: config.space.S200 }}
                      room={room}
                      relations={reactionRelations}
                      mEventId={mEventId}
                      canSendReaction={canSendReaction}
                      onReactionToggle={handleReactionToggle}
                    />
                  )
                }
                hideOthersReadReceipts={hideOthersReadReceipts}
                showDeveloperTools={showDeveloperTools}
                memberPowerTag={getMemberPowerTag(senderId)}
                accessibleTagColors={accessiblePowerTagColors}
                ownNameColor={ownNameColor || direct}
                hour24Clock={hour24Clock}
                dateFormatString={dateFormatString}
              >
                {mEvent.isRedacted() || Object.keys(mEvent.getContent() ?? {}).length === 0 ? (
                  <RedactedContent reason={mEvent.getUnsigned().redacted_because?.content.reason} />
                ) : (
                  <PolicyHiddenContent mEvent={mEvent}>
                    <PollContent
                      room={room}
                      mEvent={mEvent}
                      // Ending someone else's poll is a moderation action, so it
                      // needs redact power — the same bar as removing it.
                      canEnd={senderId === mx.getUserId() || canRedact}
                    />
                  </PolicyHiddenContent>
                )}
              </Message>
            );
          },
        ]),
      ),
      // Policy list rules (all nine type names), worded as Element words them.
      ...Object.fromEntries(
        ALL_RULE_TYPES.map((ruleType) => [
          ruleType,
          (mEventId: string, mEvent: MatrixEvent, item: number) => {
            const highlighted = focusItem?.index === item && focusItem.highlight;
            const senderId = mEvent.getSender() ?? '';
            const senderName = getMemberDisplayName(room, senderId) || getMxIdLocalPart(senderId);

            return (
              <Event
                key={mEvent.getId()}
                data-message-item={item}
                data-message-id={mEventId}
                room={room}
                mEvent={mEvent}
                highlight={highlighted}
                messageSpacing={messageSpacing}
                canDelete={canRedact || mEvent.getSender() === mx.getUserId()}
                hideOthersReadReceipts={hideOthersReadReceipts}
                showDeveloperTools={showDeveloperTools}
              >
                <EventContent
                  messageLayout={messageLayout}
                  time={
                    <Time
                      ts={mEvent.getTs()}
                      compact={messageLayout === MessageLayout.Compact}
                      hour24Clock={hour24Clock}
                      dateFormatString={dateFormatString}
                    />
                  }
                  iconSrc={Icons.Shield}
                  content={
                    <Box grow="Yes" direction="Column">
                      <Text size="T300" priority="300">
                        {renderSenderName(senderId, senderName)}
                        <PolicyRuleChangeText mEvent={mEvent} codeClassName={customHtmlCss.Code} />
                      </Text>
                    </Box>
                  }
                />
              </Event>
            );
          },
        ]),
      ),
      [StateEvent.RoomMember]: (mEventId, mEvent, item) => {
        const membershipChanged = isMembershipChanged(mEvent);
        if (membershipChanged && hideMembershipEvents) return null;
        if (!membershipChanged && hideNickAvatarEvents) return null;

        const highlighted = focusItem?.index === item && focusItem.highlight;
        // A redacted state event has no content left to describe. Parsing it
        // anyway produced a line about a membership change that is no longer
        // recorded — at best meaningless, at worst a crash on a shape the
        // parser assumes is there. Show what actually happened to it instead.
        const redacted = mEvent.isRedacted();
        const parsed = redacted ? undefined : parseMemberEvent(mEvent);

        const timeJSX = (
          <Time
            ts={mEvent.getTs()}
            compact={messageLayout === MessageLayout.Compact}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          />
        );

        return (
          <Event
            key={mEvent.getId()}
            data-message-item={item}
            data-message-id={mEventId}
            room={room}
            mEvent={mEvent}
            highlight={highlighted}
            messageSpacing={messageSpacing}
            canDelete={canRedact || mEvent.getSender() === mx.getUserId()}
            hideOthersReadReceipts={hideOthersReadReceipts}
            showDeveloperTools={showDeveloperTools}
          >
            <EventContent
              messageLayout={messageLayout}
              time={timeJSX}
              iconSrc={parsed?.icon ?? Icons.Delete}
              content={
                redacted ? (
                  <RedactedContent reason={mEvent.getUnsigned().redacted_because?.content.reason} />
                ) : (
                  <Box grow="Yes" direction="Column">
                    <Text size="T300" priority="300">
                      {parsed?.body}
                    </Text>
                  </Box>
                )
              }
            />
          </Event>
        );
      },
      [StateEvent.RoomName]: (mEventId, mEvent, item) => {
        const highlighted = focusItem?.index === item && focusItem.highlight;
        const senderId = mEvent.getSender() ?? '';
        const senderName = getMemberDisplayName(room, senderId) || getMxIdLocalPart(senderId);

        const timeJSX = (
          <Time
            ts={mEvent.getTs()}
            compact={messageLayout === MessageLayout.Compact}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          />
        );

        return (
          <Event
            key={mEvent.getId()}
            data-message-item={item}
            data-message-id={mEventId}
            room={room}
            mEvent={mEvent}
            highlight={highlighted}
            messageSpacing={messageSpacing}
            canDelete={canRedact || mEvent.getSender() === mx.getUserId()}
            hideOthersReadReceipts={hideOthersReadReceipts}
            showDeveloperTools={showDeveloperTools}
          >
            <EventContent
              messageLayout={messageLayout}
              time={timeJSX}
              iconSrc={mEvent.isRedacted() ? Icons.Delete : Icons.Hash}
              content={
                mEvent.isRedacted() ? (
                  <RedactedContent reason={mEvent.getUnsigned().redacted_because?.content.reason} />
                ) : (
                  <Box grow="Yes" direction="Column">
                    <Text size="T300" priority="300">
                      {renderSenderName(senderId, senderName)}
                      {t('Organisms.RoomCommon.changed_room_name')}
                    </Text>
                  </Box>
                )
              }
            />
          </Event>
        );
      },
      [StateEvent.RoomTopic]: (mEventId, mEvent, item) => {
        const highlighted = focusItem?.index === item && focusItem.highlight;
        const senderId = mEvent.getSender() ?? '';
        const senderName = getMemberDisplayName(room, senderId) || getMxIdLocalPart(senderId);

        const timeJSX = (
          <Time
            ts={mEvent.getTs()}
            compact={messageLayout === MessageLayout.Compact}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          />
        );

        return (
          <Event
            key={mEvent.getId()}
            data-message-item={item}
            data-message-id={mEventId}
            room={room}
            mEvent={mEvent}
            highlight={highlighted}
            messageSpacing={messageSpacing}
            canDelete={canRedact || mEvent.getSender() === mx.getUserId()}
            hideOthersReadReceipts={hideOthersReadReceipts}
            showDeveloperTools={showDeveloperTools}
          >
            <EventContent
              messageLayout={messageLayout}
              time={timeJSX}
              iconSrc={mEvent.isRedacted() ? Icons.Delete : Icons.Hash}
              content={
                mEvent.isRedacted() ? (
                  <RedactedContent reason={mEvent.getUnsigned().redacted_because?.content.reason} />
                ) : (
                  <Box grow="Yes" direction="Column">
                    <Text size="T300" priority="300">
                      {renderSenderName(senderId, senderName)}
                      {' changed room topic'}
                    </Text>
                  </Box>
                )
              }
            />
          </Event>
        );
      },
      [StateEvent.RoomAvatar]: (mEventId, mEvent, item) => {
        const highlighted = focusItem?.index === item && focusItem.highlight;
        const senderId = mEvent.getSender() ?? '';
        const senderName = getMemberDisplayName(room, senderId) || getMxIdLocalPart(senderId);

        const timeJSX = (
          <Time
            ts={mEvent.getTs()}
            compact={messageLayout === MessageLayout.Compact}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          />
        );

        return (
          <Event
            key={mEvent.getId()}
            data-message-item={item}
            data-message-id={mEventId}
            room={room}
            mEvent={mEvent}
            highlight={highlighted}
            messageSpacing={messageSpacing}
            canDelete={canRedact || mEvent.getSender() === mx.getUserId()}
            hideOthersReadReceipts={hideOthersReadReceipts}
            showDeveloperTools={showDeveloperTools}
          >
            <EventContent
              messageLayout={messageLayout}
              time={timeJSX}
              iconSrc={mEvent.isRedacted() ? Icons.Delete : Icons.Hash}
              content={
                mEvent.isRedacted() ? (
                  <RedactedContent reason={mEvent.getUnsigned().redacted_because?.content.reason} />
                ) : (
                  <Box grow="Yes" direction="Column">
                    <Text size="T300" priority="300">
                      {renderSenderName(senderId, senderName)}
                      {' changed room avatar'}
                    </Text>
                  </Box>
                )
              }
            />
          </Event>
        );
      },
      [StateEvent.GroupCallMemberPrefix]: (mEventId, mEvent, item) => {
        const highlighted = focusItem?.index === item && focusItem.highlight;
        const senderId = mEvent.getSender() ?? '';
        const senderName = getMemberDisplayName(room, senderId) || getMxIdLocalPart(senderId);

        const content = mEvent.getContent();
        const prevContent = mEvent.getPrevContent();

        const callJoined = content.application;
        if (callJoined && 'application' in prevContent) {
          return null;
        }

        const timeJSX = (
          <Time
            ts={mEvent.getTs()}
            compact={messageLayout === MessageLayout.Compact}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          />
        );

        return (
          <Event
            key={mEvent.getId()}
            data-message-item={item}
            data-message-id={mEventId}
            room={room}
            mEvent={mEvent}
            highlight={highlighted}
            messageSpacing={messageSpacing}
            canDelete={canRedact || mEvent.getSender() === mx.getUserId()}
            hideOthersReadReceipts={hideOthersReadReceipts}
            showDeveloperTools={showDeveloperTools}
          >
            <EventContent
              messageLayout={messageLayout}
              time={timeJSX}
              iconSrc={callJoined ? Icons.Phone : Icons.PhoneDown}
              content={
                <Box grow="Yes" direction="Column">
                  <Text size="T300" priority="300">
                    {renderSenderName(senderId, senderName)}
                    {callJoined ? ' joined the call' : ' ended the call'}
                  </Text>
                </Box>
              }
            />
          </Event>
        );
      },
    },
    (mEventId, mEvent, item) => {
      if (!showHiddenEvents) return null;
      const highlighted = focusItem?.index === item && focusItem.highlight;
      const senderId = mEvent.getSender() ?? '';
      const senderName = getMemberDisplayName(room, senderId) || getMxIdLocalPart(senderId);

      const timeJSX = (
        <Time
          ts={mEvent.getTs()}
          compact={messageLayout === MessageLayout.Compact}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
        />
      );

      return (
        <Event
          key={mEvent.getId()}
          data-message-item={item}
          data-message-id={mEventId}
          room={room}
          mEvent={mEvent}
          highlight={highlighted}
          messageSpacing={messageSpacing}
          canDelete={canRedact || mEvent.getSender() === mx.getUserId()}
          hideOthersReadReceipts={hideOthersReadReceipts}
          showDeveloperTools={showDeveloperTools}
        >
          <EventContent
            messageLayout={messageLayout}
            time={timeJSX}
            iconSrc={Icons.Code}
            content={
              <Box grow="Yes" direction="Column">
                <Text size="T300" priority="300">
                  {renderSenderName(senderId, senderName)}
                  {' sent '}
                  <code className={customHtmlCss.Code}>{mEvent.getType()}</code>
                  {' state event'}
                </Text>
              </Box>
            }
          />
        </Event>
      );
    },
    (mEventId, mEvent, item) => {
      if (!showHiddenEvents) return null;
      if (Object.keys(mEvent.getContent()).length === 0) return null;
      if (mEvent.getRelation()) return null;
      if (mEvent.isRedaction()) return null;

      const highlighted = focusItem?.index === item && focusItem.highlight;
      const senderId = mEvent.getSender() ?? '';
      const senderName = getMemberDisplayName(room, senderId) || getMxIdLocalPart(senderId);

      const timeJSX = (
        <Time
          ts={mEvent.getTs()}
          compact={messageLayout === MessageLayout.Compact}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
        />
      );

      return (
        <Event
          key={mEvent.getId()}
          data-message-item={item}
          data-message-id={mEventId}
          room={room}
          mEvent={mEvent}
          highlight={highlighted}
          messageSpacing={messageSpacing}
          canDelete={canRedact || mEvent.getSender() === mx.getUserId()}
          hideOthersReadReceipts={hideOthersReadReceipts}
          showDeveloperTools={showDeveloperTools}
        >
          <EventContent
            messageLayout={messageLayout}
            time={timeJSX}
            iconSrc={Icons.Code}
            content={
              <Box grow="Yes" direction="Column">
                <Text size="T300" priority="300">
                  {renderSenderName(senderId, senderName)}
                  {' sent '}
                  <code className={customHtmlCss.Code}>{mEvent.getType()}</code>
                  {' event'}
                </Text>
              </Box>
            }
          />
        </Event>
      );
    },
  );

  // Fork-only: replaces the browser's messy selection copy with a clean,
  // parseable transcript ([time] <sender> body, with reply context quoted).
  // Falls back to native copy when the selection is not a transcript-shaped
  // span of messages.
  // Item indexes that drew a row in the latest render pass. The copy handler
  // walks every item between the selection's endpoints, and the timeline holds
  // events that never draw: edits (`m.replace`), reactions, and redacted
  // messages. An edit is an `m.room.message` that survives redaction of the
  // message it edits, so a deleted-then-copied message came back as its
  // `* new text` edit body. Copying only what was drawn keeps the transcript
  // identical to what the reader selected.
  const drawnItemsRef = useRef<Set<number>>(new Set());

  const handleCopy = useCallback<ClipboardEventHandler<HTMLDivElement>>(
    (evt) => {
      // Never hijack copy from the in-message (Slate) message editor.
      if (editableActiveElement()) return;

      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

      const container = scrollRef.current;
      if (!container) return;
      const range = selection.getRangeAt(0);
      if (!container.contains(range.commonAncestorContainer)) return;

      const rootItem = (node: Node | null): HTMLElement | undefined => {
        let el: Node | null = node;
        while (el && el !== container) {
          if (el instanceof HTMLElement && el.hasAttribute('data-message-item')) return el;
          el = el.parentNode;
        }
        return undefined;
      };

      // Selection endpoints may sit on non-message nodes (day/unread
      // dividers). Widen to the message the divider belongs to: a divider
      // renders above the row it labels, so the start endpoint goes forward
      // and the end endpoint goes backward.
      const walk = (node: Node | null, forward: boolean): HTMLElement | undefined => {
        let current: Node | null = node;
        while (current && current !== container) {
          const item = rootItem(current);
          if (item) return item;
          current = (forward ? current.nextSibling : current.previousSibling) ?? current.parentNode;
        }
        return undefined;
      };

      const startEl = rootItem(range.startContainer) ?? walk(range.startContainer, true);
      const endEl = rootItem(range.endContainer) ?? walk(range.endContainer, false);
      if (!startEl || !endEl) return;

      const startAttr = startEl.getAttribute('data-message-item');
      const endAttr = endEl.getAttribute('data-message-item');
      if (startAttr === null || endAttr === null) return;
      const start = Number(startAttr);
      const end = lastItemOf(endEl);
      if (Number.isNaN(start) || Number.isNaN(end)) return;

      // A range can touch a row without taking in any of its text: a double-click on the blank
      // space after a short message selects the line break, which ends at the start of the next
      // row, and the copy became a transcript of both. A row only touched like that is left out.
      let first = start;
      let last = end;
      if (startEl !== endEl) {
        const startText = document.createRange();
        startText.setStart(range.startContainer, range.startOffset);
        startText.setEnd(startEl, startEl.childNodes.length);
        if (startText.toString() === '') {
          first = lastItemOf(startEl) + 1;
        }
        const endText = document.createRange();
        endText.setStart(endEl, 0);
        endText.setEnd(range.endContainer, range.endOffset);
        if (endText.toString() === '') {
          last = Number(endAttr) - 1;
        }
        // Nothing but the break between rows is selected: native copy.
        if (last < first) {
          return;
        }
      }

      const itemFrom = Math.min(first, last);
      const itemTo = Math.max(first, last);

      // Selecting inside a single message keeps native copy unless the whole
      // message row is covered, so raw text snippets stay copyable. Selections
      // spanning multiple messages always produce a transcript of every
      // touched message in full.
      if (itemFrom === itemTo) {
        if (!rootItem(range.startContainer) || !rootItem(range.endContainer)) return;
        // Whole-row check with false-positive margins: drags that begin a few
        // pixels left/right of the body still count as covering the row.
        const fullRange = document.createRange();
        fullRange.selectNodeContents(startEl);
        const coversWholeItem =
          range.compareBoundaryPoints(Range.START_TO_START, fullRange) <= 0 &&
          range.compareBoundaryPoints(Range.END_TO_END, fullRange) >= 0;
        if (!coversWholeItem) return;
      }

      const { linkedTimelines } = timelineRef.current;
      const transcript: string[] = [];
      for (let item = itemFrom; item <= itemTo; item += 1) {
        const [eventTimeline, baseIndex] = getTimelineAndBaseIndex(linkedTimelines, item);
        const mEvent =
          eventTimeline &&
          getTimelineEvent(eventTimeline, getTimelineRelativeIndex(item, baseIndex));
        // Never copy content the timeline hides — see `drawnItemsRef`.
        if (mEvent && eventTimeline && drawnItemsRef.current.has(item)) {
          const line = eventToTranscriptLine(
            room,
            mEvent,
            eventTimeline.getTimelineSet(),
            hour24Clock,
            itemFrom === itemTo ? TranscriptForm.BodyOnly : TranscriptForm.Line,
          );
          if (line) transcript.push(line);
        }
      }

      if (transcript.length === 0) return;
      evt.clipboardData.setData('text/plain', transcript.join('\n'));
      evt.preventDefault();
    },
    [room, hour24Clock],
  );

  const membersRevision = useRoomMembersRevision(room);
  const rowCacheRef = useRef<TimelineRowCache<ReactNode>>(undefined);
  rowCacheRef.current ??= new TimelineRowCache();
  const rowCache = rowCacheRef.current;
  // Every value the `renderMatrixEvent` renderers above read that is not the row's own (those are
  // in `timelineRowInputs`). One missing here leaves rows stale until something else changes them.
  rowCache.begin([
    mx,
    room,
    room.hasEncryptionStateEvent(),
    membersRevision,
    // Timestamps say "Today" and "Yesterday".
    new Date().toDateString(),
    t,
    messageLayout,
    messageSpacing,
    hour24Clock,
    dateFormatString,
    ownNameColor,
    direct,
    hideMembershipEvents,
    hideNickAvatarEvents,
    hideOthersReadReceipts,
    showHiddenEvents,
    showDeveloperTools,
    showUrlPreview,
    mediaAutoLoad,
    renderBotKeyboards,
    renderLocationMap,
    htmlReactParserOptions,
    linkifyOpts,
    imagePackRooms,
    canRedact,
    canDeleteOwn,
    canSendReaction,
    canPinEvent,
    getMemberPowerTag,
    accessiblePowerTagColors,
    // `parseMemberEvent` is built from this one.
    handleUserClick,
    handleReplyClick,
    handleOpenReply,
    handleOpenThread,
    handleReactionToggle,
    handleSwitchInline,
    handleEdit,
  ]);

  let prevEvent: MatrixEvent | undefined;
  /**
   * The previous event this pass *looked at*, rendered or not.
   *
   * Distinct from `prevEvent`, which only advances for events that draw a row.
   * A read receipt is allowed to point at an event the timeline never renders —
   * a reaction, an edit, a thread reply — and when it did, the divider's test
   * (`prevEvent` is the read-up-to event) could never become true and the "new
   * messages" line simply did not appear. Which is the case people actually hit:
   * the last thing that happened in a busy room is very often a reaction.
   */
  let prevIteratedEventId: string | undefined;
  let isPrevRendered = false;
  let newDivider = false;
  let dayDivider = false;
  /**
   * Event id of the message heading the run currently being walked.
   *
   * Grouping is decided here and nowhere else — `collapsed` below is the same
   * decision, one message at a time — so this is the only place that can say
   * which message owns a collapsed one's header. Messages need it to publish
   * hover to that header (see `state/hoveredMessageGroup`).
   *
   * Carried in the same mutable-walk style as `prevEvent`, and with the same
   * lifetime: both are reset per render pass, so a group that starts above the
   * rendered window simply re-heads at the first message in it — which is also
   * exactly what `collapsed` does, since `isPrevRendered` starts false.
   */
  let groupHeadEventId: string | undefined;
  const eventRenderer = (item: number): RenderedTimelineRow | undefined => {
    const [eventTimeline, baseIndex] = getTimelineAndBaseIndex(timeline.linkedTimelines, item);
    if (!eventTimeline) return undefined;
    const timelineSet = eventTimeline?.getTimelineSet();
    const mEvent = getTimelineEvent(eventTimeline, getTimelineRelativeIndex(item, baseIndex));
    const mEventId = mEvent?.getId();

    if (!mEvent || !mEventId) return undefined;

    // Before any of the filters below, so an unrendered event can still anchor
    // the divider — see `prevIteratedEventId`.
    if (!newDivider && readUptoEventIdRef.current) {
      newDivider = prevIteratedEventId === readUptoEventIdRef.current;
    }
    prevIteratedEventId = mEventId;

    const eventSender = mEvent.getSender();
    if (eventSender && ignoredUsersSet.has(eventSender)) {
      return undefined;
    }
    if (mEvent.isRedacted() && !showHiddenEvents) {
      return undefined;
    }
    // Read in the thread instead; the root's summary leads there.
    if (!threadRepliesInTimeline && isThreadReply(mEvent)) {
      return undefined;
    }

    if (!dayDivider) {
      dayDivider = prevEvent ? !inSameDay(prevEvent.getTs(), mEvent.getTs()) : false;
    }

    const collapsed =
      isPrevRendered &&
      !dayDivider &&
      (!newDivider || eventSender === mx.getUserId()) &&
      prevEvent !== undefined &&
      prevEvent.getSender() === eventSender &&
      prevEvent.getType() === mEvent.getType() &&
      // One account posting as several webhook or bridge identities must not
      // fold them under the first one's name.
      profileGroupKey(prevEvent.getContent()) === profileGroupKey(mEvent.getContent()) &&
      minuteDifference(prevEvent.getTs(), mEvent.getTs()) < 2;

    // An uncollapsed message starts a new group and therefore heads it. A
    // collapsed one inherits the head of the run it continues; the `??` is only
    // reachable if a collapsed message is the first thing this pass renders,
    // which `isPrevRendered` rules out, and it degrades to "heads itself".
    if (!collapsed) groupHeadEventId = mEventId;
    const eventGroupHeadId = groupHeadEventId ?? mEventId;

    const renderRowEvent = (): ReactNode => {
      const renderedEvent = renderMatrixEvent(
        mEvent.getType(),
        typeof mEvent.getStateKey() === 'string',
        mEventId,
        mEvent,
        item,
        timelineSet,
        collapsed,
        eventGroupHeadId,
      );
      // One event that cannot render (hostile or malformed content) must not take the room, or the
      // app, down with it: it shows as a failed message instead.
      return (
        renderedEvent && (
          <ErrorBoundary
            key={mEventId}
            fallback={
              <MessageBase space={messageSpacing}>
                <MessageFailedContent />
              </MessageBase>
            }
          >
            {renderedEvent}
          </ErrorBoundary>
        )
      );
    };
    const eventJSX = reactionOrEditEvent(mEvent)
      ? null
      : rowCache.row(
          mEventId,
          timelineRowInputs(mEventId, mEvent, timelineSet, {
            item,
            collapsed,
            groupHeadEventId: eventGroupHeadId,
            highlighted: focusItem?.index === item && focusItem.highlight,
            editing: editId === mEventId,
          }),
          renderRowEvent,
        );
    prevEvent = mEvent;
    isPrevRendered = !!eventJSX;

    const newDividerJSX =
      newDivider && eventJSX && eventSender !== mx.getUserId() ? (
        <MessageBase space={messageSpacing}>
          <Box data-divider="new" gap="100" justifyContent="End" alignItems="Center">
            <Line style={{ flexGrow: 1 }} variant="Success" size="300" />
            <Badge as="span" size="400" variant="Success" fill="Solid" radii="300">
              <Text size="L400" style={{ textTransform: 'uppercase' }}>
                New
              </Text>
            </Badge>
          </Box>
        </MessageBase>
      ) : null;

    const dayDividerJSX =
      dayDivider && eventJSX ? (
        <MessageBase space={messageSpacing}>
          <TimelineDivider data-divider="day" variant="Surface">
            <Badge as="span" size="500" variant="Secondary" fill="None" radii="300">
              <Text size="L400">
                {(() => {
                  if (today(mEvent.getTs())) return 'Today';
                  if (yesterday(mEvent.getTs())) return 'Yesterday';
                  return timeDayMonthYear(mEvent.getTs());
                })()}
              </Text>
            </Badge>
          </TimelineDivider>
        </MessageBase>
      ) : null;

    if (!eventJSX) return undefined;
    if (newDividerJSX) newDivider = false;
    if (dayDividerJSX) dayDivider = false;

    return {
      item,
      mEventId,
      mEvent,
      collapsed,
      groupHeadEventId: eventGroupHeadId,
      eventJSX,
      newDividerJSX,
      dayDividerJSX,
    };
  };

  const renderRow = (row: RenderedTimelineRow) => {
    if (!row.newDividerJSX && !row.dayDividerJSX) return row.eventJSX;
    return (
      <React.Fragment key={row.mEventId}>
        {row.newDividerJSX}
        {row.dayDividerJSX}
        {row.eventJSX}
      </React.Fragment>
    );
  };

  // Element-style membership summaries. Only rows that actually draw take part,
  // so an event the timeline hides (a reaction, an edit, a hidden profile
  // change, an ignored user) neither joins a run nor splits one. A row carrying
  // a date or "new messages" divider can start a run but not continue one, so
  // the divider keeps sitting between the events it separates.
  const groupMembership = groupMembershipEvents && !hideMembershipEvents;
  const renderedRows = getItems()
    .map(eventRenderer)
    .filter((row): row is RenderedTimelineRow => row !== undefined);
  rowCache.end();
  drawnItemsRef.current = new Set(renderedRows.map((row) => row.item));

  /**
   * The previews of a message that can share a grid with its neighbours: links
   * and nothing else. A reply, a reaction, a thread or buttons belong to one
   * message, so they keep its previews with it.
   */
  const runLinksOf = ({ mEvent, mEventId }: RenderedTimelineRow): SentPreviewLink[] | undefined => {
    if (mEvent.getType() !== MessageEvent.RoomMessage || mEvent.isRedacted()) return undefined;
    if (mEvent.replyEventId || mEvent.threadRootId || mEvent.isThreadRoot) return undefined;

    const timelineSet = room.getUnfilteredTimelineSet();
    const editedEvent = getEditedEvent(mEventId, mEvent, timelineSet);
    const content = editedEvent?.getContent()['m.new_content'] ?? mEvent.getContent();
    const { msgtype, body, formatted_body: formattedBody } = content;
    if (msgtype !== MsgType.Text || typeof body !== 'string' || !isLinkOnlyBody(body)) {
      return undefined;
    }
    if (content[BotContentKey.ReplyMarkup]) return undefined;
    const reactions = getEventReactions(timelineSet, mEventId)?.getSortedAnnotationsByKey();
    if (reactions && reactions.length > 0) return undefined;
    // Hidden until the reader asks for it, one message at a time.
    const sender = mEvent.getSender();
    if (sender && sender !== mx.getUserId() && policyMatcher?.matchUser(sender)) return undefined;

    const urls = extractPreviewUrls(
      body,
      typeof formattedBody === 'string' ? formattedBody : undefined,
    );
    const links = messagePreviewLinks(content, urls, {
      readBundled: readBundledUrlPreviews,
      bundledOnly:
        readBundledUrlPreviews && encUrlPreviewBundledOnly && room.hasEncryptionStateEvent(),
    });
    if (links.length === 0) return undefined;
    // Played in place, in its own message.
    if (links.some((link) => isMediaAutoEmbedUrl(link.url, autoEmbedHosts))) return undefined;
    return links.map((link) => ({ ...link, ts: mEvent.getTs(), eventId: mEventId }));
  };
  const linkRuns = groupLinkRuns
    ? buildLinkRuns(
        renderedRows,
        (row) => row.mEventId,
        runLinksOf,
        (row) => row.collapsed && !row.newDividerJSX && !row.dayDividerJSX,
      )
    : new Map<string, SentPreviewLink[]>();
  // Every message reads the runs from context, so an equal map must stay the
  // same object or each pass would render all of them again.
  const linkRunsKey = JSON.stringify([...linkRuns]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableLinkRuns = useMemo(() => linkRuns, [linkRunsKey]);

  /** A picture that can be a tile. What belongs to one message, such as a reply, stays in its row. */
  const isTileRow = ({ mEvent, mEventId }: RenderedTimelineRow): boolean => {
    if (mEvent.getType() !== MessageEvent.RoomMessage || mEvent.isRedacted()) return false;
    if (mEvent.replyEventId || mEvent.threadRootId || mEvent.isThreadRoot) return false;
    // A failed one needs its Retry button, an edited one its editor.
    if (mEvent.status === EventStatus.NOT_SENT || editId === mEventId) return false;
    const editedEvent = getEditedEvent(mEventId, mEvent, room.getUnfilteredTimelineSet());
    const content = editedEvent?.getContent()['m.new_content'] ?? mEvent.getContent();
    if (!isTileContent(content) || content[BotContentKey.ReplyMarkup]) return false;
    // Hidden until the reader asks for it, one message at a time.
    const sender = mEvent.getSender();
    return !sender || sender === mx.getUserId() || !policyMatcher?.matchUser(sender);
  };
  const mediaRuns = groupMediaRuns
    ? splitMediaRuns(
        renderedRows,
        isTileRow,
        (row) => row.collapsed && !row.newDividerJSX && !row.dayDividerJSX,
      )
    : [];
  const mediaRunNamesRef = useRef<ReadonlyMap<string, string>>(new Map());
  const mediaRunNames = nameMediaRuns(
    mediaRuns.map((rows) => rows.map((row) => row.mEventId)),
    mediaRunNamesRef.current,
  );
  useEffect(() => {
    mediaRunNamesRef.current = mediaRunNames.byId;
  });

  const renderMediaRun = (rows: RenderedTimelineRow[], name: string) => {
    const [first] = rows;
    const last = rows[rows.length - 1];
    const senderId = first.mEvent.getSender() ?? '';
    return (
      <React.Fragment key={`media-run-${name}`}>
        {first.newDividerJSX}
        {first.dayDividerJSX}
        <Message
          data-message-item={first.item}
          data-media-run={last.item}
          runEventIds={rows.map((row) => row.mEventId)}
          room={room}
          mEvent={first.mEvent}
          messageSpacing={messageSpacing}
          messageLayout={messageLayout}
          collapse={first.collapsed}
          groupHeadEventId={first.groupHeadEventId}
          highlight={false}
          onUserClick={handleUserClick}
          onUsernameClick={handleUserClick}
          onReplyClick={handleReplyClick}
          onThreadClick={handleOpenThread}
          onReactionToggle={handleReactionToggle}
          hideOthersReadReceipts={hideOthersReadReceipts}
          memberPowerTag={getMemberPowerTag(senderId)}
          accessibleTagColors={accessiblePowerTagColors}
          ownNameColor={ownNameColor || direct}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
        >
          <MediaRunGrid
            tiles={rows.map((row) => ({ eventId: row.mEventId, node: row.eventJSX }))}
            focusEventId={focusItem?.eventId}
          />
        </Message>
      </React.Fragment>
    );
  };
  // By item: the grid stands where the first of its messages would, the others draw nothing.
  const mediaRunRows = new Map<number, ReactNode>();
  mediaRuns.forEach((rows, index) =>
    rows.forEach((row, position) =>
      mediaRunRows.set(
        row.item,
        position === 0 ? renderMediaRun(rows, mediaRunNames.names[index]) : null,
      ),
    ),
  );

  const timelineRows = groupMembership
    ? groupMembershipRuns(
        renderedRows,
        (row) => row.mEvent.getType() === StateEvent.RoomMember,
        (row) => !!(row.newDividerJSX || row.dayDividerJSX),
      )
    : renderedRows.map((row) => ({ kind: 'single' as const, row }));

  /**
   * Runs opened by this pass because the event being jumped to is inside one.
   *
   * A highlighted jump (a permalink, a reply, a search hit, a notification)
   * must land on the event itself, not on a summary standing in for it. The
   * run is recorded as open once this pass commits, so it stays open after the
   * highlight wears off two seconds later instead of snapping shut under the
   * reader. A plain jump to the read marker is not highlighted and leaves runs
   * alone — it lands on the summary, which is where that event is.
   */
  const autoOpenedRuns: string[][] = [];

  const renderMembershipRun = (rows: RenderedTimelineRow[]) => {
    const [first] = rows;
    const eventIds = rows.map((row) => row.mEventId);
    const focusToOpen =
      !!focusItem?.highlight &&
      runOpenedForFocusRef.current !== focusItem &&
      rows.some((row) => row.item === focusItem.index);
    const stored = eventIds
      .map((id) => runExpansionRef.current.get(id))
      .find((value) => value !== undefined);
    const expanded = focusToOpen || (stored ?? false);
    if (focusToOpen) {
      autoOpenedRuns.push(eventIds);
    }

    // The summary carries the first event's item index: it stands where that
    // event would, so the paginator's scroll restore, `scrollToItem` (which
    // falls back to the nearest earlier item with an element) and the content
    // anchor all treat it as that event's row. The later events of a collapsed
    // run have no element, which those already handle the same way as an event
    // that renders nothing.
    return (
      <React.Fragment key={`membership-run-${first.mEventId}`}>
        {first.newDividerJSX}
        {first.dayDividerJSX}
        <MembershipEventGroup
          data-message-item={first.item}
          room={room}
          events={rows.map((row) => row.mEvent)}
          expanded={expanded}
          onToggle={() => handleToggleMembershipRun(eventIds, !expanded)}
          messageLayout={messageLayout}
          messageSpacing={messageSpacing}
          hideOthersReadReceipts={hideOthersReadReceipts}
          hour24Clock={hour24Clock}
          dateFormatString={dateFormatString}
          onUserClick={handleUserClick}
        />
        {expanded && rows.map((row) => row.eventJSX)}
      </React.Fragment>
    );
  };

  const timelineJSX = timelineRows.map((entry) => {
    if (entry.kind === 'group') return renderMembershipRun(entry.rows);
    const mediaRunRow = mediaRunRows.get(entry.row.item);
    return mediaRunRow === undefined ? renderRow(entry.row) : mediaRunRow;
  });

  useEffect(() => (scrollRef.current ? manageRows(scrollRef.current) : undefined), []);

  // Commits `autoOpenedRuns`, and brings the jumped-to event into view: when
  // the jump was started by `handleOpenEvent`, its scroll ran before this pass
  // drew the event, so it could only aim at the summary above it.
  useLayoutEffect(() => {
    if (autoOpenedRuns.length === 0) return;
    autoOpenedRuns.forEach((eventIds) =>
      eventIds.forEach((id) => runExpansionRef.current.set(id, true)),
    );
    runOpenedForFocusRef.current = focusItem;
    if (!focusItem) return;
    scrollToItem(focusItem.index, {
      behavior: 'instant',
      align: 'center',
      stopInView: true,
    });
    recordFollowMetrics();
  });

  return (
    <Box grow="Yes" style={{ position: 'relative' }}>
      {unreadInfo?.readUptoEventId && !unreadInfo?.inLiveTimeline && (
        <TimelineFloat position="Top">
          <Chip
            variant="Primary"
            radii="Pill"
            outlined
            before={<Icon size="50" src={Icons.MessageUnread} />}
            onClick={handleJumpToUnread}
          >
            <Text size="L400">Jump to Unread</Text>
          </Chip>

          <Chip
            variant="SurfaceVariant"
            radii="Pill"
            outlined
            before={<Icon size="50" src={Icons.CheckTwice} />}
            onClick={handleMarkAsRead}
          >
            <Text size="L400">Mark as Read</Text>
          </Chip>
        </TimelineFloat>
      )}
      <MessageKeybinds
        room={room}
        onSetEditId={setEditId}
        editor={editor}
        canDelete={canDeleteEvent}
      />
      <MessageAnnouncer
        room={room}
        isHidden={(userId) => ignoredUsersSet.has(userId) || !!policyMatcher?.matchUser(userId)}
      />
      <Scroll
        ref={scrollRef}
        className={css.TimelineScroll}
        visibility="Hover"
        role="log"
        aria-label={`Messages in ${room.name}`}
        // MessageAnnouncer reads new ones; see there.
        aria-live="off"
      >
        <Box
          direction="Column"
          justifyContent="End"
          style={{ minHeight: '100%', padding: `${config.space.S600} 0` }}
          onCopy={handleCopy}
        >
          {!canPaginateBack && rangeAtStart && getItems().length > 0 && (
            <div
              data-room-intro
              style={{
                padding: `${config.space.S700} ${config.space.S400} ${config.space.S600} ${
                  messageLayout === MessageLayout.Compact ? config.space.S400 : toRem(64)
                }`,
              }}
            >
              <RoomIntro room={room} />
            </div>
          )}
          {paginationStalled && rangeAtStart && (
            <div
              style={{
                padding: `${config.space.S600} ${config.space.S400}`,
                textAlign: 'center',
              }}
            >
              <Text size="T300" priority="300">
                Older messages could not be loaded: the server keeps returning the same ones. A
                browser extension that strips link parameters can cause this.
              </Text>
            </div>
          )}
          {(canPaginateBack || !rangeAtStart) &&
            !(paginationStalled && rangeAtStart) &&
            (messageLayout === MessageLayout.Compact ? (
              <>
                <MessageBase>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase ref={observeBackAnchor}>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
              </>
            ) : (
              <>
                <MessageBase>
                  <DefaultPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <DefaultPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase ref={observeBackAnchor}>
                  <DefaultPlaceholder key={getItems().length} />
                </MessageBase>
              </>
            ))}

          <LinkRunProvider value={stableLinkRuns}>{timelineJSX}</LinkRunProvider>

          {(!liveTimelineLinked || !rangeAtEnd) &&
            (messageLayout === MessageLayout.Compact ? (
              <>
                <MessageBase ref={observeFrontAnchor}>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <CompactPlaceholder key={getItems().length} />
                </MessageBase>
              </>
            ) : (
              <>
                <MessageBase ref={observeFrontAnchor}>
                  <DefaultPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <DefaultPlaceholder key={getItems().length} />
                </MessageBase>
                <MessageBase>
                  <DefaultPlaceholder key={getItems().length} />
                </MessageBase>
              </>
            ))}
          <span ref={atBottomAnchorRef} />
        </Box>
      </Scroll>
      {!atBottom && (
        <TimelineFloat position="Bottom">
          <Chip
            variant="SurfaceVariant"
            radii="Pill"
            outlined
            before={<Icon size="50" src={Icons.ArrowBottom} />}
            onClick={handleJumpToLatest}
          >
            <Text size="L400">Jump to Latest</Text>
          </Chip>
        </TimelineFloat>
      )}
    </Box>
  );
}
