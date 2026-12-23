import { describe, expect, it, vi } from 'vitest';
import {
  EventStatus,
  EventTimelineSet,
  MatrixClient,
  MatrixEvent,
  Room,
  RelationType,
} from 'matrix-js-sdk';
import { RowPlacement, TimelineRowCache, sameInputs, timelineRowInputs } from './timelineRowCache';

const ROOM_ID = '!room:example.org';
const ALICE = '@alice:example.org';
const BOB = '@bob:example.org';

const placement: RowPlacement = {
  item: 3,
  collapsed: false,
  groupHeadEventId: '$msg',
  highlighted: false,
  editing: false,
};

const message = (id: string, content: object = {}, sender = ALICE): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    type: 'm.room.message',
    room_id: ROOM_ID,
    sender,
    origin_server_ts: 1000,
    content: { msgtype: 'm.text', body: id, ...content },
  });

const setup = async (...events: MatrixEvent[]) => {
  const client = new MatrixClient({ baseUrl: 'https://example.org', userId: ALICE });
  const room = new Room(ROOM_ID, client, ALICE, { timelineSupport: true });
  const add = (...added: MatrixEvent[]) => room.addLiveEvents(added, { addToState: false });
  await add(...events);
  return { room, add, set: room.getUnfilteredTimelineSet() };
};

const inputs = (set: EventTimelineSet, mEvent: MatrixEvent, over: Partial<RowPlacement> = {}) =>
  timelineRowInputs(mEvent.getId()!, mEvent, set, { ...placement, ...over });

const relation = (type: string, relType: RelationType, content: object, sender = ALICE) =>
  new MatrixEvent({
    event_id: `$${relType}`,
    type,
    room_id: ROOM_ID,
    sender,
    origin_server_ts: 2000,
    content: { ...content, 'm.relates_to': { rel_type: relType, event_id: '$msg', key: '👍' } },
  });

const redact = (room: Room, target: MatrixEvent) =>
  target.makeRedacted(
    new MatrixEvent({
      event_id: '$redaction',
      type: 'm.room.redaction',
      room_id: ROOM_ID,
      sender: ALICE,
      redacts: target.getId(),
      content: {},
    }),
    room,
  );

describe('timelineRowInputs', () => {
  it('stays equal while another message arrives', async () => {
    const msg = message('$msg');
    const { set, add } = await setup(msg);
    const before = inputs(set, msg);
    await add(message('$other', {}, BOB));
    expect(sameInputs(before, inputs(set, msg))).toBe(true);
  });

  it.each<[string, Partial<RowPlacement>]>([
    ['item', { item: 4 }],
    ['collapsed', { collapsed: true }],
    ['group head', { groupHeadEventId: '$earlier' }],
    ['highlight', { highlighted: true }],
    ['editing', { editing: true }],
  ])('changes with the placement: %s', async (_, over) => {
    const msg = message('$msg');
    const { set } = await setup(msg);
    expect(sameInputs(inputs(set, msg), inputs(set, msg, over))).toBe(false);
  });

  it('changes with the send status', async () => {
    const msg = message('$msg');
    const { set } = await setup(msg);
    const before = inputs(set, msg);
    msg.setStatus(EventStatus.NOT_SENT);
    expect(sameInputs(before, inputs(set, msg))).toBe(false);
  });

  it('changes when the message is redacted, then stays equal', async () => {
    const msg = message('$msg');
    const { room, set } = await setup(msg);
    const before = inputs(set, msg);
    redact(room, msg);
    const after = inputs(set, msg);
    expect(sameInputs(before, after)).toBe(false);
    expect(sameInputs(after, inputs(set, msg))).toBe(true);
  });

  it('changes when the message is edited', async () => {
    const msg = message('$msg');
    const { set, add } = await setup(msg);
    const before = inputs(set, msg);
    await add(
      relation('m.room.message', RelationType.Replace, {
        msgtype: 'm.text',
        body: '* new',
        'm.new_content': { msgtype: 'm.text', body: 'new' },
      }),
    );
    expect(sameInputs(before, inputs(set, msg))).toBe(false);
  });

  it('changes with the first reaction', async () => {
    const msg = message('$msg');
    const { set, add } = await setup(msg);
    const before = inputs(set, msg);
    await add(relation('m.reaction', RelationType.Annotation, {}, BOB));
    expect(sameInputs(before, inputs(set, msg))).toBe(false);
  });

  it('changes when the message decrypts', async () => {
    const msg = new MatrixEvent({
      event_id: '$msg',
      type: 'm.room.encrypted',
      room_id: ROOM_ID,
      sender: ALICE,
      content: { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'x' },
    });
    const { set } = await setup(msg);
    const before = inputs(set, msg);
    await msg.attemptDecryption({
      decryptEvent: async () => ({
        clearEvent: { type: 'm.room.message', content: { msgtype: 'm.text', body: 'clear' } },
      }),
    } as unknown as Parameters<MatrixEvent['attemptDecryption']>[0]);
    expect(msg.getType()).toBe('m.room.message');
    expect(sameInputs(before, inputs(set, msg))).toBe(false);
  });

  it('changes when the message it replies to is redacted', async () => {
    const target = message('$target', {}, BOB);
    const reply = message('$msg', { 'm.relates_to': { 'm.in_reply_to': { event_id: '$target' } } });
    const { room, set } = await setup(target, reply);
    const before = inputs(set, reply);
    redact(room, target);
    expect(sameInputs(before, inputs(set, reply))).toBe(false);
  });

  it('changes when the message joins a thread', async () => {
    const msg = message('$msg');
    const { set } = await setup(msg);
    const before = inputs(set, msg);
    vi.spyOn(msg, 'threadRootId', 'get').mockReturnValue('$root');
    expect(sameInputs(before, inputs(set, msg))).toBe(false);
  });
});

describe('TimelineRowCache', () => {
  const pass = (cache: TimelineRowCache<object>, scope: unknown[], ids: string[], input = 1) => {
    const render = vi.fn(() => ({}));
    cache.begin(scope);
    const results = ids.map((id) => cache.row(id, [input], render));
    cache.end();
    return { results, rendered: render.mock.calls.length };
  };

  it('renders only the new row on the next pass', () => {
    const cache = new TimelineRowCache<object>();
    const first = pass(cache, ['s'], ['a', 'b']);
    const second = pass(cache, ['s'], ['a', 'b', 'c']);
    expect(second.rendered).toBe(1);
    expect(second.results[0]).toBe(first.results[0]);
  });

  it('renders a row again when its inputs change', () => {
    const cache = new TimelineRowCache<object>();
    pass(cache, ['s'], ['a']);
    expect(pass(cache, ['s'], ['a'], 2).rendered).toBe(1);
  });

  it('renders every row again when the scope changes', () => {
    const cache = new TimelineRowCache<object>();
    pass(cache, ['s'], ['a', 'b']);
    expect(pass(cache, ['t'], ['a', 'b']).rendered).toBe(2);
  });

  it('forgets rows that left the range', () => {
    const cache = new TimelineRowCache<object>();
    pass(cache, ['s'], ['a', 'b']);
    pass(cache, ['s'], ['b']);
    expect(pass(cache, ['s'], ['a', 'b']).rendered).toBe(1);
  });
});
