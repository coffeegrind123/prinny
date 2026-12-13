import { EventEmitter } from 'events';
import { describe, expect, it } from 'vitest';
import { MatrixClient, MatrixEvent, MatrixEventEvent, Room } from 'matrix-js-sdk';
import { aggregateDecryptedRelation } from './useDecryptedRelation';
import { getEventReactions } from '../utils/room';

const ROOM_ID = '!r:example.org';

// A client just real enough for a Room, a timeline and relation aggregation.
const fakeClient = () =>
  Object.assign(new EventEmitter(), {
    getUserId: () => '@me:example.org',
    supportsThreads: () => false,
    isInitialSyncComplete: () => true,
    getRoom: () => null,
    decryptEventIfNeeded: async () => undefined,
  }) as unknown as MatrixClient;

const target = () =>
  new MatrixEvent({
    type: 'm.room.message',
    event_id: '$target',
    room_id: ROOM_ID,
    sender: '@a:example.org',
    origin_server_ts: 1,
    content: { msgtype: 'm.text', body: 'hi' },
  });

const encryptedReaction = () =>
  new MatrixEvent({
    type: 'm.room.encrypted',
    event_id: '$reaction',
    room_id: ROOM_ID,
    sender: '@b:example.org',
    origin_server_ts: 2,
    // Relations stay unencrypted next to the ciphertext, as the spec has it.
    content: {
      algorithm: 'm.megolm.v1.aes-sha2',
      ciphertext: 'x',
      'm.relates_to': { rel_type: 'm.annotation', event_id: '$target', key: '👍' },
    },
  });

const decryptAsReaction = (event: MatrixEvent) =>
  event.attemptDecryption({
    decryptEvent: async () => ({
      clearEvent: {
        type: 'm.reaction',
        room_id: ROOM_ID,
        content: {
          'm.relates_to': { rel_type: 'm.annotation', event_id: '$target', key: '👍' },
        },
      },
    }),
  } as never);

describe('aggregateDecryptedRelation', () => {
  it('has the reaction aggregated by the time it reports, so a re-render shows it', async () => {
    const room = new Room(ROOM_ID, fakeClient(), '@me:example.org');
    room.addLiveEvents([target()], { addToState: false });

    const reaction = encryptedReaction();
    const timelineSet = room.getUnfilteredTimelineSet();

    // The client hears Decrypted before the SDK's own deferred aggregation has run: at that
    // moment the message still has no reactions, so re-rendering then would show nothing.
    let reactionsAtDecrypted: unknown = 'not called';
    const reported = new Promise<boolean>((resolve) => {
      reaction.once(MatrixEventEvent.Decrypted, () => {
        reactionsAtDecrypted = getEventReactions(timelineSet, '$target');
        resolve(aggregateDecryptedRelation(room, reaction));
      });
    });
    // Added after the listener, as in the client: event-mapper re-emits Decrypted to the client
    // when it creates the event, before the timeline queues the SDK's own aggregation.
    room.addLiveEvents([reaction], { addToState: false });
    expect(getEventReactions(timelineSet, '$target')).toBeUndefined();
    await decryptAsReaction(reaction);

    expect(await reported).toBe(true);
    expect(reactionsAtDecrypted).toBeUndefined();
    const keys = getEventReactions(timelineSet, '$target')
      ?.getSortedAnnotationsByKey()
      ?.map(([key]) => key);
    expect(keys).toEqual(['👍']);
  });

  it('ignores events that relate to nothing loaded', async () => {
    const room = new Room(ROOM_ID, fakeClient(), '@me:example.org');
    const reaction = encryptedReaction();
    await decryptAsReaction(reaction);
    expect(await aggregateDecryptedRelation(room, reaction)).toBe(false);
  });
});
