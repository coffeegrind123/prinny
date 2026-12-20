import { EventType, IEventWithRoomId, MatrixEvent, RelationType } from 'matrix-js-sdk';
import type { IndexEvent } from './api';

/**
 * What goes into the search index, decided in one place for the crawler and
 * for live events.
 *
 * Indexed: text-bearing `m.room.message` events (and edits of them), room names
 * and topics, as Element's indexer does. Not indexed: anything that failed to
 * decrypt, anything redacted, verification requests (a msgtype starting with
 * `m.key.verification`), and messages with no body.
 *
 * An edit (`m.replace`) is indexed as its own event with its new body and the
 * id it replaces; the index shows only the newest edit by the original sender
 * (`store.rs`), which is how search results already render an edit: its new
 * content, opening the original.
 */

export type IndexProfile = { displayname?: string; avatarUrl?: string };

type MessageContent = {
  msgtype?: unknown;
  body?: unknown;
  url?: unknown;
  file?: { url?: unknown };
  'm.new_content'?: MessageContent;
  'm.relates_to'?: { rel_type?: unknown; event_id?: unknown };
};

const VERIFICATION_MSGTYPE_PREFIX = 'm.key.verification';

const hasAttachment = (content: MessageContent): boolean =>
  typeof content.url === 'string' || typeof content.file?.url === 'string';

const nonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

/** The event as the index stores and later returns it: decrypted, with its room. */
const toSource = (mEvent: MatrixEvent, roomId: string): IEventWithRoomId =>
  ({ ...mEvent.getEffectiveEvent(), room_id: roomId }) as IEventWithRoomId;

/**
 * The index entry for an event, or undefined when it should not be indexed.
 * `profile` is the sender's profile at the time, when the caller knows it
 * (the crawler reads it from the page's member state).
 */
export const toIndexEvent = (
  mEvent: MatrixEvent,
  roomId: string,
  profile?: IndexProfile,
): IndexEvent | undefined => {
  const eventId = mEvent.getId();
  const sender = mEvent.getSender();
  if (!eventId || !sender || eventId.startsWith('~')) return undefined;
  if (mEvent.isRedacted() || mEvent.isDecryptionFailure()) return undefined;
  if (mEvent.isEncrypted() && mEvent.getType() === EventType.RoomMessageEncrypted) {
    // Not decrypted (yet): there is nothing to index.
    return undefined;
  }

  const base = {
    eventId,
    roomId,
    sender,
    ts: mEvent.getTs(),
    source: toSource(mEvent, roomId),
    displayname: profile?.displayname,
    avatarUrl: profile?.avatarUrl,
  };

  const type = mEvent.getType();

  if (type === EventType.RoomName || type === EventType.RoomTopic) {
    if (mEvent.getStateKey() !== '') return undefined;
    const content = mEvent.getContent<{ name?: unknown; topic?: unknown }>();
    const text = type === EventType.RoomName ? content.name : content.topic;
    if (!nonEmptyString(text)) return undefined;
    return {
      ...base,
      kind: type === EventType.RoomName ? 'name' : 'topic',
      body: text,
      hasUrl: false,
    };
  }

  if (type !== EventType.RoomMessage) return undefined;

  // Read loosely and checked field by field: it came off the wire.
  const content = mEvent.getContent() as MessageContent;
  const relation = content['m.relates_to'];
  const isEdit =
    relation?.rel_type === RelationType.Replace && typeof relation.event_id === 'string';

  // An edit's searchable content is its m.new_content; its own body is the
  // "* new text" fallback for clients that do not understand edits.
  const effective = isEdit ? content['m.new_content'] : content;
  if (!effective) return undefined;

  const msgtype = typeof effective.msgtype === 'string' ? effective.msgtype : undefined;
  if (!msgtype || msgtype.startsWith(VERIFICATION_MSGTYPE_PREFIX)) return undefined;
  if (!nonEmptyString(effective.body)) return undefined;

  return {
    ...base,
    kind: 'message',
    msgtype,
    body: effective.body,
    hasUrl: hasAttachment(effective),
    replaces: isEdit ? (relation.event_id as string) : undefined,
  };
};

/**
 * The event a redaction removes, when `mEvent` is one. Room v11 moved `redacts`
 * into the content; matrix-js-sdk's `getAssociatedId()` reads only the old
 * top-level field, so both are read here.
 */
export const redactedEventId = (mEvent: MatrixEvent): string | undefined => {
  if (!mEvent.isRedaction()) return undefined;
  const inContent = mEvent.getContent<{ redacts?: unknown }>().redacts;
  if (typeof inContent === 'string') return inContent;
  return mEvent.event.redacts;
};
