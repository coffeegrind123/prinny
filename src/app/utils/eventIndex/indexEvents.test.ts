import { describe, expect, it } from 'vitest';
import { MatrixEvent } from 'matrix-js-sdk';
import { redactedEventId, toIndexEvent } from './indexEvents';

const ROOM = '!room:test';

const event = (fields: Record<string, unknown>) =>
  new MatrixEvent({
    event_id: '$e',
    sender: '@alice:test',
    origin_server_ts: 1000,
    room_id: ROOM,
    ...fields,
  });

describe('toIndexEvent', () => {
  it('indexes a text message with its profile', () => {
    const entry = toIndexEvent(
      event({ type: 'm.room.message', content: { msgtype: 'm.text', body: 'hello' } }),
      ROOM,
      { displayname: 'Alice', avatarUrl: 'mxc://test/a' },
    );
    expect(entry).toMatchObject({
      eventId: '$e',
      roomId: ROOM,
      sender: '@alice:test',
      ts: 1000,
      kind: 'message',
      msgtype: 'm.text',
      body: 'hello',
      hasUrl: false,
      displayname: 'Alice',
      avatarUrl: 'mxc://test/a',
    });
    expect(entry?.replaces).toBeUndefined();
    expect(entry?.source.room_id).toBe(ROOM);
    expect(entry?.source.content.body).toBe('hello');
  });

  it('marks attachments, plain or encrypted', () => {
    const plain = toIndexEvent(
      event({
        type: 'm.room.message',
        content: { msgtype: 'm.image', body: 'cat.png', url: 'mxc://a/b' },
      }),
      ROOM,
    );
    const encrypted = toIndexEvent(
      event({
        type: 'm.room.message',
        content: { msgtype: 'm.file', body: 'doc.pdf', file: { url: 'mxc://a/c' } },
      }),
      ROOM,
    );
    expect(plain?.hasUrl).toBe(true);
    expect(encrypted?.hasUrl).toBe(true);
  });

  it('indexes an edit by its new content and points at the original', () => {
    const entry = toIndexEvent(
      event({
        event_id: '$edit',
        type: 'm.room.message',
        content: {
          msgtype: 'm.text',
          body: '* fixed text',
          'm.new_content': { msgtype: 'm.notice', body: 'fixed text' },
          'm.relates_to': { rel_type: 'm.replace', event_id: '$orig' },
        },
      }),
      ROOM,
    );
    expect(entry).toMatchObject({
      eventId: '$edit',
      body: 'fixed text',
      msgtype: 'm.notice',
      replaces: '$orig',
    });
  });

  it('keeps a reply as an ordinary message', () => {
    const entry = toIndexEvent(
      event({
        type: 'm.room.message',
        content: {
          msgtype: 'm.text',
          body: 'answer',
          'm.relates_to': { 'm.in_reply_to': { event_id: '$q' } },
        },
      }),
      ROOM,
    );
    expect(entry?.replaces).toBeUndefined();
    expect(entry?.body).toBe('answer');
  });

  it('skips what has nothing to search', () => {
    const skipped = [
      event({ type: 'm.room.message', content: { msgtype: 'm.text', body: '   ' } }),
      event({ type: 'm.room.message', content: { body: 'no msgtype' } }),
      event({
        type: 'm.room.message',
        content: { msgtype: 'm.key.verification.request', body: 'verify' },
      }),
      event({
        type: 'm.room.message',
        content: {
          msgtype: 'm.text',
          body: '* x',
          'm.relates_to': { rel_type: 'm.replace', event_id: '$o' },
        },
      }),
      event({ type: 'm.reaction', content: { 'm.relates_to': {} } }),
      event({ type: 'm.room.encrypted', content: { algorithm: 'm.megolm.v1.aes-sha2' } }),
      event({
        event_id: '~local',
        type: 'm.room.message',
        content: { msgtype: 'm.text', body: 'x' },
      }),
      event({
        type: 'm.room.message',
        content: {},
        unsigned: { redacted_because: { type: 'm.room.redaction', content: {} } },
      }),
    ];
    skipped.forEach((mEvent) => expect(toIndexEvent(mEvent, ROOM)).toBeUndefined());
  });

  it('indexes room names and topics, but only the room state ones', () => {
    expect(
      toIndexEvent(event({ type: 'm.room.name', state_key: '', content: { name: 'Plans' } }), ROOM),
    ).toMatchObject({ kind: 'name', body: 'Plans' });
    expect(
      toIndexEvent(
        event({ type: 'm.room.topic', state_key: '', content: { topic: 'Weekend trip' } }),
        ROOM,
      ),
    ).toMatchObject({ kind: 'topic', body: 'Weekend trip' });
    expect(
      toIndexEvent(event({ type: 'm.room.name', state_key: 'x', content: { name: 'n' } }), ROOM),
    ).toBeUndefined();
    expect(
      toIndexEvent(event({ type: 'm.room.topic', state_key: '', content: { topic: '' } }), ROOM),
    ).toBeUndefined();
  });
});

describe('redactedEventId', () => {
  it('names the redacted event, in either redaction format', () => {
    expect(redactedEventId(event({ type: 'm.room.redaction', redacts: '$old', content: {} }))).toBe(
      '$old',
    );
    expect(redactedEventId(event({ type: 'm.room.redaction', content: { redacts: '$new' } }))).toBe(
      '$new',
    );
    expect(
      redactedEventId(event({ type: 'm.room.message', content: { msgtype: 'm.text', body: 'x' } })),
    ).toBeUndefined();
  });
});
