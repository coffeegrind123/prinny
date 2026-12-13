import { IconName, IconSrc } from 'folds';

import {
  EventTimeline,
  EventTimelineSet,
  EventType,
  IMentions,
  IPowerLevelsContent,
  IPushRule,
  IPushRules,
  JoinRule,
  MatrixClient,
  MatrixEvent,
  MsgType,
  NotificationCountType,
  ReceiptType,
  RelationType,
  Room,
  RoomMember,
} from 'matrix-js-sdk';
import { CryptoBackend } from 'matrix-js-sdk/lib/common-crypto/CryptoBackend';
import { getLocalReadTs } from '../state/readMarkers';
import { AccountDataEvent } from '../../types/matrix/accountData';
import {
  IRoomCreateContent,
  MarkedUnreadContent,
  Membership,
  MessageEvent,
  NotificationType,
  RoomAccountDataEvent,
  RoomToParents,
  RoomType,
  StateEvent,
  UnreadInfo,
} from '../../types/matrix/room';
import { sanitizeText } from './sanitize';
import { stripUnsafeTextChars } from './unsafeText';
import { isMediaMsgType } from './mediaCaption';

export const getStateEvent = (
  room: Room,
  eventType: StateEvent,
  stateKey = '',
): MatrixEvent | undefined =>
  room.getLiveTimeline().getState(EventTimeline.FORWARDS)?.getStateEvents(eventType, stateKey) ??
  undefined;

export const getStateEvents = (room: Room, eventType: StateEvent): MatrixEvent[] =>
  room.getLiveTimeline().getState(EventTimeline.FORWARDS)?.getStateEvents(eventType) ?? [];

export const getAccountData = (
  mx: MatrixClient,
  eventType: AccountDataEvent,
): MatrixEvent | undefined => mx.getAccountData(eventType as any);

export const getMDirects = (mDirectEvent: MatrixEvent): Set<string> => {
  const roomIds = new Set<string>();
  const userIdToDirects = mDirectEvent?.getContent();

  if (userIdToDirects === undefined) return roomIds;

  Object.keys(userIdToDirects).forEach((userId) => {
    const directs = userIdToDirects[userId];
    if (Array.isArray(directs)) {
      directs.forEach((id) => {
        if (typeof id === 'string') roomIds.add(id);
      });
    }
  });

  return roomIds;
};

export const isDirectInvite = (room: Room | null, myUserId: string | null): boolean => {
  if (!room || !myUserId) return false;
  const me = room.getMember(myUserId);
  const memberEvent = me?.events?.member;
  const content = memberEvent?.getContent();
  return content?.is_direct === true;
};

export const isSpace = (room: Room | null): boolean => {
  if (!room) return false;
  const event = getStateEvent(room, StateEvent.RoomCreate);
  if (!event) return false;
  return event.getContent().type === RoomType.Space;
};

export const isTombstoned = (room: Room | null | undefined): boolean =>
  !!room && getStateEvent(room, StateEvent.RoomTombstone) !== undefined;

export const isRoom = (room: Room | null): boolean => {
  if (!room) return false;
  const event = getStateEvent(room, StateEvent.RoomCreate);
  if (!event) return true;
  return event.getContent().type !== RoomType.Space;
};

export const isUnsupportedRoom = (room: Room | null): boolean => {
  if (!room) return false;
  const event = getStateEvent(room, StateEvent.RoomCreate);
  if (!event) return true; // Consider room unsupported if m.room.create event doesn't exist
  return event.getContent().type !== undefined && event.getContent().type !== RoomType.Space;
};

export function isValidChild(mEvent: MatrixEvent): boolean {
  return (
    mEvent.getType() === StateEvent.SpaceChild &&
    Array.isArray(mEvent.getContent<{ via: string[] }>().via)
  );
}

export const getAllParents = (roomToParents: RoomToParents, roomId: string): Set<string> => {
  const allParents = new Set<string>();

  const addAllParentIds = (rId: string) => {
    if (allParents.has(rId)) return;
    allParents.add(rId);

    const parents = roomToParents.get(rId);
    parents?.forEach((id) => addAllParentIds(id));
  };
  addAllParentIds(roomId);
  allParents.delete(roomId);
  return allParents;
};

export const getSpaceChildren = (room: Room) =>
  getStateEvents(room, StateEvent.SpaceChild).reduce<string[]>((filtered, mEvent) => {
    const stateKey = mEvent.getStateKey();
    if (isValidChild(mEvent) && stateKey) {
      filtered.push(stateKey);
    }
    return filtered;
  }, []);

export const mapParentWithChildren = (
  roomToParents: RoomToParents,
  roomId: string,
  children: string[],
) => {
  const allParents = getAllParents(roomToParents, roomId);
  children.forEach((childId) => {
    if (allParents.has(childId)) {
      // Space cycle detected.
      return;
    }
    const parents = roomToParents.get(childId) ?? new Set<string>();
    parents.add(roomId);
    roomToParents.set(childId, parents);
  });
};

export const getRoomToParents = (mx: MatrixClient): RoomToParents => {
  const map: RoomToParents = new Map();
  mx.getRooms()
    .filter((room) => isSpace(room))
    .forEach((room) => mapParentWithChildren(map, room.roomId, getSpaceChildren(room)));

  return map;
};

export const getOrphanParents = (roomToParents: RoomToParents, roomId: string): string[] => {
  const parents = getAllParents(roomToParents, roomId);
  const orphanParents = Array.from(parents).filter(
    (parentRoomId) => !roomToParents.has(parentRoomId),
  );

  return orphanParents;
};

export const isMutedRule = (rule: IPushRule) =>
  // Check for empty actions (new spec) or dont_notify (deprecated)
  (rule.actions.length === 0 || rule.actions[0] === 'dont_notify') &&
  rule.conditions?.[0]?.kind === 'event_match';

export const findMutedRule = (overrideRules: IPushRule[], roomId: string) =>
  overrideRules.find((rule) => rule.rule_id === roomId && isMutedRule(rule));

export const getNotificationType = (mx: MatrixClient, roomId: string): NotificationType => {
  let roomPushRule: IPushRule | undefined;
  try {
    roomPushRule = mx.getRoomPushRule('global', roomId);
  } catch {
    roomPushRule = undefined;
  }

  if (!roomPushRule) {
    const overrideRules = mx.getAccountData(EventType.PushRules)?.getContent<IPushRules>()
      ?.global?.override;
    if (!overrideRules) return NotificationType.Default;

    return findMutedRule(overrideRules, roomId) ? NotificationType.Mute : NotificationType.Default;
  }

  if (roomPushRule.actions[0] === 'notify') return NotificationType.AllMessages;
  return NotificationType.MentionsAndKeywords;
};

const NOTIFICATION_EVENT_TYPES = [
  'm.room.create',
  'm.room.message',
  'm.room.encrypted',
  'm.room.member',
  'm.sticker',
];
export const isNotificationEvent = (mEvent: MatrixEvent) => {
  const eType = mEvent.getType();
  if (!NOTIFICATION_EVENT_TYPES.includes(eType)) {
    return false;
  }
  if (eType === 'm.room.member') return false;

  if (mEvent.isRedacted()) return false;
  if (mEvent.getRelation()?.rel_type === 'm.replace') return false;

  return true;
};

export const roomHaveNotification = (room: Room): boolean => {
  const total = room.getUnreadNotificationCount(NotificationCountType.Total);
  const highlight = room.getUnreadNotificationCount(NotificationCountType.Highlight);

  return total > 0 || highlight > 0;
};

/** When the user's latest read receipt, public or private, was sent; 0 without one. */
export const getReadReceiptTs = (room: Room, userId: string): number =>
  Math.max(
    room.getReadReceiptForUserId(userId, false, ReceiptType.Read)?.data.ts ?? 0,
    room.getReadReceiptForUserId(userId, false, ReceiptType.ReadPrivate)?.data.ts ?? 0,
  );

export const roomHaveUnread = (mx: MatrixClient, room: Room) => {
  const userId = mx.getUserId();
  if (!userId) return false;
  const readUpToId = room.getEventReadUpTo(userId);
  const liveEvents = room.getLiveTimeline().getEvents();

  if (liveEvents[liveEvents.length - 1]?.getSender() === userId) {
    return false;
  }

  // The SDK ignores a receipt whose event is not loaded, the usual case after
  // a restart, when only the cached sync window is in memory. The receipt's
  // own timestamp, or the one we remember sending, still says when we read.
  // Only used then: a loaded receipt is exact, and one rewound by "mark
  // unread" carries a newer timestamp than the events it leaves unread.
  const readTs = readUpToId
    ? 0
    : Math.max(
        room.getReadReceiptForUserId(userId, false, ReceiptType.Read)?.data.ts ?? 0,
        room.getReadReceiptForUserId(userId, false, ReceiptType.ReadPrivate)?.data.ts ?? 0,
        getLocalReadTs(room.roomId),
      );

  for (let i = liveEvents.length - 1; i >= 0; i -= 1) {
    const event = liveEvents[i];
    if (!event) return false;
    if (event.getId() === readUpToId) return false;
    if (isNotificationEvent(event)) return event.getTs() > readTs;
  }
  // Nothing in the loaded window can notify, so there is nothing to show.
  return false;
};

/**
 * MSC2867: has the user explicitly flagged this room as unread?
 *
 * Both identifiers are read because they coexist in the wild — the stable key
 * has only been spec since Matrix 1.12, and clients that predate it (or never
 * migrated) still write `com.famedly.marked_unread`. The stable key wins where
 * both are present, and a key whose `unread` is explicitly `false` counts as
 * "not marked" rather than falling through to the other one: `false` is a
 * deliberate clear, not an absence.
 */
export const getRoomMarkedUnread = (room: Room): boolean => {
  const stable = room
    .getAccountData(RoomAccountDataEvent.MarkedUnread)
    ?.getContent<MarkedUnreadContent>();
  if (typeof stable?.unread === 'boolean') return stable.unread;

  const legacy = room
    .getAccountData(RoomAccountDataEvent.MarkedUnreadLegacy)
    ?.getContent<MarkedUnreadContent>();
  return legacy?.unread === true;
};

/** Whether an m.receipt event carries a receipt (of any type) from `userId`. */
export const receiptIncludesUser = (mEvent: MatrixEvent, userId: string): boolean =>
  Object.values(mEvent.getContent()).some(
    (receiptTypes) =>
      typeof receiptTypes === 'object' &&
      receiptTypes !== null &&
      Object.values(receiptTypes).some(
        (users) => typeof users === 'object' && users !== null && userId in users,
      ),
  );

export const getUnreadInfo = (room: Room): UnreadInfo => {
  const total = room.getUnreadNotificationCount(NotificationCountType.Total);
  const highlight = room.getUnreadNotificationCount(NotificationCountType.Highlight);
  return {
    roomId: room.roomId,
    highlight,
    total: highlight > total ? highlight : total,
    marked: getRoomMarkedUnread(room),
  };
};

export const getUnreadInfos = (mx: MatrixClient): UnreadInfo[] => {
  const unreadInfos = mx.getRooms().reduce<UnreadInfo[]>((unread, room) => {
    if (room.isSpaceRoom()) return unread;
    if (room.getMyMembership() !== 'join') return unread;
    if (getNotificationType(mx, room.roomId) === NotificationType.Mute) return unread;

    // A room the user marked unread carries no notification and no unread
    // event, so it only reaches the atom because of the third clause. Without
    // it the flag round-trips to the server and changes nothing on screen.
    if (roomHaveNotification(room) || roomHaveUnread(mx, room) || getRoomMarkedUnread(room)) {
      unread.push(getUnreadInfo(room));
    }

    return unread;
  }, []);
  return unreadInfos;
};

export const getRoomIconSrc = (
  icons: Record<IconName, IconSrc>,
  roomType?: string,
  joinRule?: JoinRule,
): IconSrc => {
  if (roomType === RoomType.Space) {
    if (joinRule === JoinRule.Public) return icons.SpaceGlobe;
    if (
      joinRule === JoinRule.Invite ||
      joinRule === JoinRule.Knock ||
      joinRule === JoinRule.Private
    ) {
      return icons.SpaceLock;
    }
    return icons.Space;
  }

  if (roomType === RoomType.Call) {
    if (joinRule === JoinRule.Public) return icons.VolumeHighGlobe;
    if (
      joinRule === JoinRule.Invite ||
      joinRule === JoinRule.Knock ||
      joinRule === JoinRule.Private
    ) {
      return icons.VolumeHighLock;
    }
    return icons.VolumeHigh;
  }

  if (joinRule === JoinRule.Public) return icons.HashGlobe;
  if (
    joinRule === JoinRule.Invite ||
    joinRule === JoinRule.Knock ||
    joinRule === JoinRule.Private
  ) {
    return icons.HashLock;
  }
  return icons.Hash;
};

export const getRoomAvatarUrl = (
  mx: MatrixClient,
  room: Room,
  size: 32 | 96 = 32,
  useAuthentication = false,
): string | undefined => {
  const mxcUrl = room.getMxcAvatarUrl();
  return mxcUrl
    ? (mx.mxcUrlToHttp(mxcUrl, size, size, 'crop', undefined, false, useAuthentication) ??
        undefined)
    : undefined;
};

/**
 * The picture of a direct chat: the other person's when there is one other person, else the
 * room's own. A group chat never shows one member's picture; the server's joined count decides,
 * since with lazy-loaded members the SDK can offer a member of a bigger chat as the fallback.
 */
export const getDirectRoomAvatarMxc = (room: Room): string | undefined => {
  const roomAvatar = room.getMxcAvatarUrl() ?? undefined;
  if (room.getJoinedMemberCount() > 2) {
    return roomAvatar;
  }
  return room.getAvatarFallbackMember()?.getMxcAvatarUrl() ?? roomAvatar;
};

export const getDirectRoomAvatarUrl = (
  mx: MatrixClient,
  room: Room,
  size: 32 | 96 = 32,
  useAuthentication = false,
): string | undefined => {
  const mxcUrl = getDirectRoomAvatarMxc(room);
  if (!mxcUrl) {
    return undefined;
  }

  return (
    mx.mxcUrlToHttp(mxcUrl, size, size, 'crop', undefined, false, useAuthentication) ?? undefined
  );
};

export const trimReplyFromBody = (body: string): string => {
  const match = body.match(/^> <.+?> .+\n(>.*\n)*?\n/m);
  if (!match) return body;
  return body.slice(match[0].length);
};

export const trimReplyFromFormattedBody = (formattedBody: string): string => {
  const suffix = '</mx-reply>';
  const i = formattedBody.lastIndexOf(suffix);
  if (i < 0) {
    return formattedBody;
  }
  return formattedBody.slice(i + suffix.length);
};

export const parseReplyBody = (userId: string, body: string) =>
  `> <${userId}> ${body.replace(/\n/g, '\n> ')}\n\n`;

export const parseReplyFormattedBody = (
  roomId: string,
  userId: string,
  eventId: string,
  formattedBody: string,
): string => {
  const replyToLink = `<a href="https://matrix.to/#/${encodeURIComponent(
    roomId,
  )}/${encodeURIComponent(eventId)}">In reply to</a>`;
  // `userId` is the *sender-reported* ID of the event being replied to, so it
  // reaches here straight from the remote homeserver. The Matrix user-ID
  // grammar forbids `<`, `>` and `"`, but a hostile or buggy server is under no
  // obligation to honour it, and this string is interpolated into HTML that we
  // then send as `formatted_body`. Escape at the interpolation point so a
  // non-conforming ID can only ever become text, never markup.
  const userLink = `<a href="https://matrix.to/#/${encodeURIComponent(userId)}">${sanitizeText(
    userId,
  )}</a>`;

  return `<mx-reply><blockquote>${replyToLink}${userLink}<br />${formattedBody}</blockquote></mx-reply>`;
};

const SPOILER_PLACEHOLDER = '[spoiler]';

/**
 * A notification body with spoilered text replaced by `[spoiler]`. OS
 * notifications show plain text, so without this a spoiler is revealed in the
 * toast and kept in the notification history. The formatted body's spoiler
 * spans are authoritative when present; otherwise the markdown `||x||` syntax
 * is the only signal. DOMParser documents are inert, so parsing the remote
 * HTML here runs no script and loads nothing.
 */
export const redactSpoilers = (content: Record<string, unknown>, body: string): string => {
  const formatted = content.formatted_body;
  if (typeof formatted === 'string' && formatted.includes('data-mx-spoiler')) {
    const doc = new DOMParser().parseFromString(formatted, 'text/html');
    doc.querySelectorAll('mx-reply').forEach((el) => el.remove());
    doc.querySelectorAll('[data-mx-spoiler]').forEach((el) => {
      el.textContent = SPOILER_PLACEHOLDER;
    });
    doc.querySelectorAll('br').forEach((el) => el.replaceWith('\n'));
    doc.querySelectorAll('p, div, li, blockquote').forEach((el) => el.append('\n'));
    return (doc.body.textContent ?? '').trim();
  }
  return body.replace(/\|\|[\s\S]+?\|\|/g, SPOILER_PLACEHOLDER);
};

export const getMemberDisplayName = (room: Room, userId: string): string | undefined => {
  const member = room.getMember(userId);
  const name = member?.rawDisplayName;
  if (name === userId) return undefined;
  // A name made only of invisible or override characters is no name at all.
  return name === undefined ? undefined : stripUnsafeTextChars(name) || undefined;
};

/** The room name for display, without invisible or bidi override characters. */
export const getRoomName = (room: Room): string => stripUnsafeTextChars(room.name);

export const getMemberSearchStr = (
  member: RoomMember,
  query: string,
  mxIdToName: (mxId: string) => string,
): string[] => [
  member.rawDisplayName === member.userId ? mxIdToName(member.userId) : member.rawDisplayName,
  query.startsWith('@') || query.indexOf(':') > -1 ? member.userId : mxIdToName(member.userId),
];

export const getMemberAvatarMxc = (room: Room, userId: string): string | undefined => {
  const member = room.getMember(userId);
  return member?.getMxcAvatarUrl();
};

export const isMembershipChanged = (mEvent: MatrixEvent): boolean =>
  mEvent.getContent().membership !== mEvent.getPrevContent().membership ||
  mEvent.getContent().reason !== mEvent.getPrevContent().reason;

export const decryptAllTimelineEvent = async (mx: MatrixClient, timeline: EventTimeline) => {
  const crypto = mx.getCrypto();
  if (!crypto) return;
  /**
   * `shouldAttemptDecryption()` rather than `isEncrypted()`.
   *
   * `isEncrypted()` is only `type === 'm.room.encrypted'`, and a redaction does
   * not change the type — it empties the content. Retrying one of those hands
   * the Rust crypto a content object with no `algorithm` field, which it
   * rejects with `DecryptionError[missing field 'algorithm' at line 1 column
   * 124]`; the number is small because what is left after a redaction is a
   * stub. The SDK's own predicate already excludes redacted events, plus ones
   * that are mid-flight or already decrypted, so this stops re-decrypting the
   * whole timeline on every retry as well.
   */
  const decryptionPromises = timeline
    .getEvents()
    .filter((event) => event.shouldAttemptDecryption())
    .reverse()
    .map((event) => event.attemptDecryption(crypto as CryptoBackend, { isRetry: true }));
  await Promise.allSettled(decryptionPromises);
};

export const getReactionContent = (eventId: string, key: string, shortcode?: string) => ({
  'm.relates_to': {
    event_id: eventId,
    key,
    rel_type: 'm.annotation',
  },
  shortcode,
});

/**
 * The key to actually react with, given the one the picker produced.
 *
 * Matrix groups reactions by exact key string. That is fine for a unicode
 * emoji, which everybody spells the same way, and wrong for a custom one: two
 * people who react with the same image upload it separately and end up with
 * two `mxc://` URIs, so the timeline shows two chips of one each instead of
 * one chip of two.
 *
 * `shortcode` is the part that *is* the same for both of them — a mashup
 * derives it from its two halves, and pack emotes carry the pack's name for it
 * — so when an image reaction with a matching shortcode is already on the
 * event, join it under its key rather than starting a rival chip. Toggling
 * back off finds it there too.
 *
 * Unicode keys are returned untouched: they already agree.
 */
export const matchingReactionKey = (
  annotationsByKey: [string, Set<MatrixEvent>][],
  key: string,
  shortcode?: string,
): string => {
  if (!shortcode || !key.startsWith('mxc://')) return key;
  if (annotationsByKey.some(([k]) => k === key)) return key;

  const existing = annotationsByKey.find(
    ([k, events]) =>
      k.startsWith('mxc://') &&
      Array.from(events).some(
        (mEvent) => !mEvent.isRedacted() && mEvent.getContent().shortcode === shortcode,
      ),
  );

  return existing ? existing[0] : key;
};

export const getEventReactions = (timelineSet: EventTimelineSet, eventId: string) =>
  timelineSet.relations.getChildEventsForEvent(
    eventId,
    RelationType.Annotation,
    EventType.Reaction,
  );

export const getEventEdits = (timelineSet: EventTimelineSet, eventId: string, eventType: string) =>
  timelineSet.relations.getChildEventsForEvent(eventId, RelationType.Replace, eventType);

export const getLatestEdit = (
  targetEvent: MatrixEvent,
  editEvents: MatrixEvent[],
): MatrixEvent | undefined => {
  const eventByTargetSender = (rEvent: MatrixEvent) =>
    rEvent.getSender() === targetEvent.getSender();
  return editEvents.sort((m1, m2) => m2.getTs() - m1.getTs()).find(eventByTargetSender);
};

export const getEditedEvent = (
  mEventId: string,
  mEvent: MatrixEvent,
  timelineSet: EventTimelineSet,
): MatrixEvent | undefined => {
  const edits = getEventEdits(timelineSet, mEventId, mEvent.getType());
  return edits && getLatestEdit(mEvent, edits.getRelations());
};

/**
 * Find an event in a room by id, looking harder than `room.findEventById`.
 *
 * The room's own lookup only covers what is in its timelines. Anything that
 * lives in the relations store instead — a reaction, an edit — is invisible to
 * it, and so is an event that only exists in the unfiltered set. Checking both
 * is what makes an action on such an event work at all rather than silently
 * doing nothing.
 */
export const findRoomEventById = (
  room: Room,
  eventId: string,
  timelineSet?: EventTimelineSet,
): MatrixEvent | undefined => {
  const set = timelineSet ?? room.getUnfilteredTimelineSet();
  return set.findEventById(eventId) ?? room.findEventById(eventId) ?? undefined;
};

/**
 * The text a reply draft quotes, and the formatted version of it.
 *
 * `content.body` is the obvious source and it is not always there. A poll
 * (`m.poll.start`) has a question, not a body; an extensible event (MSC1767)
 * carries its text under `m.text`; an edited message's real text is in the
 * edit's `m.new_content`. The composer used to require a plain string `body`
 * before it would arm a reply at all, so replying to any of those was a click
 * that did nothing and explained nothing.
 */
export const getReplyDraftBody = (
  mEvent: MatrixEvent,
  timelineSet: EventTimelineSet,
): { body: string; formattedBody?: string } => {
  const eventId = mEvent.getId();
  const editedEvent = eventId ? getEditedEvent(eventId, mEvent, timelineSet) : undefined;
  const content: Record<string, any> =
    editedEvent?.getContent()['m.new_content'] ?? mEvent.getContent();

  const formattedBody =
    typeof content.formatted_body === 'string' ? content.formatted_body : undefined;

  if (typeof content.body === 'string') return { body: content.body, formattedBody };

  // MSC1767 text, in both the string and the `[{body}]` shapes it is written in.
  const extensibleText = content['m.text'];
  if (typeof extensibleText === 'string') return { body: extensibleText, formattedBody };
  if (Array.isArray(extensibleText) && typeof extensibleText[0]?.body === 'string') {
    return { body: extensibleText[0].body, formattedBody };
  }
  if (typeof extensibleText?.body === 'string') {
    return { body: extensibleText.body, formattedBody };
  }

  // A poll quotes its question, which is the only part of it a reader would
  // recognise in a reply chip.
  const pollQuestion = content['org.matrix.msc3381.poll.start']?.question ?? content.question;
  if (typeof pollQuestion?.['org.matrix.msc1767.text'] === 'string') {
    return { body: pollQuestion['org.matrix.msc1767.text'], formattedBody };
  }
  if (typeof pollQuestion?.body === 'string') return { body: pollQuestion.body, formattedBody };

  return { body: '', formattedBody };
};

export const canEditEvent = (mx: MatrixClient, mEvent: MatrixEvent) => {
  const content = mEvent.getContent();
  const relationType = content['m.relates_to']?.rel_type;
  return (
    mEvent.getSender() === mx.getUserId() &&
    (!relationType || relationType === RelationType.Thread) &&
    mEvent.getType() === MessageEvent.RoomMessage &&
    (content.msgtype === MsgType.Text ||
      content.msgtype === MsgType.Emote ||
      content.msgtype === MsgType.Notice ||
      isMediaMsgType(content.msgtype))
  );
};

export const getLatestEditableEvt = (
  timeline: EventTimeline,
  canEdit: (mEvent: MatrixEvent) => boolean,
): MatrixEvent | undefined => {
  const events = timeline.getEvents();

  for (let i = events.length - 1; i >= 0; i -= 1) {
    const evt = events[i];
    if (canEdit(evt)) return evt;
  }
  return undefined;
};

export const reactionOrEditEvent = (mEvent: MatrixEvent) =>
  mEvent.getRelation()?.rel_type === RelationType.Annotation ||
  mEvent.getRelation()?.rel_type === RelationType.Replace;

export const getMentionContent = (userIds: string[], room: boolean): IMentions => {
  const mMentions: IMentions = {};
  if (userIds.length > 0) {
    mMentions.user_ids = userIds;
  }
  if (room) {
    mMentions.room = true;
  }

  return mMentions;
};

export const getCommonRooms = (
  mx: MatrixClient,
  rooms: string[],
  otherUserId: string,
): string[] => {
  const commonRooms: string[] = [];

  rooms.forEach((roomId) => {
    const room = mx.getRoom(roomId);
    if (!room || room.getMyMembership() !== Membership.Join) return;

    const common = room.hasMembershipState(otherUserId, Membership.Join);
    if (common) {
      commonRooms.push(roomId);
    }
  });

  return commonRooms;
};

export const bannedInRooms = (mx: MatrixClient, rooms: string[], otherUserId: string): boolean =>
  rooms.some((roomId) => {
    const room = mx.getRoom(roomId);
    if (!room || room.getMyMembership() !== Membership.Join) return false;

    const banned = room.hasMembershipState(otherUserId, Membership.Ban);
    return banned;
  });

export const getAllVersionsRoomCreator = (room: Room): Set<string> => {
  const creators = new Set<string>();

  const createEvent = getStateEvent(room, StateEvent.RoomCreate);
  const createContent = createEvent?.getContent<IRoomCreateContent>();
  const creator = createEvent?.getSender();
  if (typeof creator === 'string') creators.add(creator);

  if (createContent && Array.isArray(createContent.additional_creators)) {
    createContent.additional_creators.forEach((c) => {
      if (typeof c === 'string') creators.add(c);
    });
  }

  return creators;
};

export const guessPerfectParent = (
  mx: MatrixClient,
  roomId: string,
  parents: string[],
): string | undefined => {
  if (parents.length === 1) {
    return parents[0];
  }

  const getSpecialUsers = (rId: string): string[] => {
    const specialUsers: Set<string> = new Set();

    const r = mx.getRoom(rId);
    if (!r) return [];

    getAllVersionsRoomCreator(r).forEach((c) => specialUsers.add(c));

    const powerLevels = getStateEvent(
      r,
      StateEvent.RoomPowerLevels,
    )?.getContent<IPowerLevelsContent>();

    const { users_default: usersDefault, users } = powerLevels ?? {};
    const defaultPower = typeof usersDefault === 'number' ? usersDefault : 0;

    if (typeof users === 'object')
      Object.keys(users).forEach((userId) => {
        if (users[userId] > defaultPower) {
          specialUsers.add(userId);
        }
      });

    return Array.from(specialUsers);
  };

  let perfectParent: string | undefined;
  let score = 0;

  const roomSpecialUsers = getSpecialUsers(roomId);
  parents.forEach((parentId) => {
    const parentSpecialUsers = getSpecialUsers(parentId);
    const matchedUsersCount = parentSpecialUsers.filter((userId) =>
      roomSpecialUsers.includes(userId),
    ).length;

    if (matchedUsersCount > score) {
      score = matchedUsersCount;
      perfectParent = parentId;
    }
  });

  return perfectParent;
};

/**
 * Redact and show it at once. We run with the SDK's chronological pending-event
 * ordering, whose `addPendingEvent` never marks the target locally redacted
 * (only the detached ordering does), so a delete or an un-react stayed on
 * screen until the server's echo came back through sync. Mark the target with
 * the local echo of the redaction now, and undo it if the request fails.
 */
export const redactEventOptimistically = (
  mx: MatrixClient,
  room: Room,
  eventId: string,
  opts?: { reason?: string },
) => {
  const txnId = mx.makeTxnId();
  const request = mx.redactEvent(room.roomId, eventId, txnId, opts);
  const target = room.findEventById(eventId);
  // `sendCompleteEvent` adds the local echo synchronously, under this id.
  const redaction = room.findEventById(`~${room.roomId}:${txnId}`);
  if (!target || !redaction || target.isRedacted()) return request;

  target.markLocallyRedacted(redaction);
  return request.catch(async (err) => {
    target.unmarkLocallyRedacted();
    // Marking a reaction redacted removed it from its annotation counts.
    const relatesTo = target.getRelation()?.event_id;
    if (relatesTo && target.getType() === EventType.Reaction) {
      await getEventReactions(room.getUnfilteredTimelineSet(), relatesTo)?.addEvent(target);
    }
    throw err;
  });
};
