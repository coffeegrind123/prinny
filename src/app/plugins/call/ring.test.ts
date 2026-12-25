import { describe, expect, it, vi } from 'vitest';
import { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk';
import { declineRing, isOwnDecline, isRingOver, wasRingSettled } from './ring';

const ME = '@me:example.org';
const RING = '$ring';

const event = (type: string, sender: string, relatesTo: object) =>
  new MatrixEvent({
    type,
    sender,
    room_id: '!room:example.org',
    event_id: '$event',
    content: { 'm.relates_to': relatesTo },
  });
const toRing = { rel_type: 'm.reference', event_id: RING };

describe('declineRing', () => {
  // The caller's Element Call waits for a decline of the notification it sent (MSC4310).
  it('refers to the ring, not to the caller being in the call', async () => {
    const sendRtcDecline = vi.fn(async () => ({ event_id: '$decline' }));
    await declineRing({ sendRtcDecline } as unknown as MatrixClient, {
      room: { roomId: '!room:example.org' } as Room,
      ringEventId: RING,
    });
    expect(sendRtcDecline).toHaveBeenCalledWith('!room:example.org', RING);
  });
});

describe('isOwnDecline', () => {
  const decline = 'org.matrix.msc4310.rtc.decline';

  it('sees a decline from another device, encrypted or not', () => {
    expect(isOwnDecline(event(decline, ME, toRing), ME, RING)).toBe(true);
    expect(isOwnDecline(event('m.room.encrypted', ME, toRing), ME, RING)).toBe(true);
  });

  it('leaves the ring alone when someone else declines, or another ring is declined', () => {
    expect(isOwnDecline(event(decline, '@bob:example.org', toRing), ME, RING)).toBe(false);
    const other = { ...toRing, event_id: '$other' };
    expect(isOwnDecline(event(decline, ME, other), ME, RING)).toBe(false);
  });

  it('is not a reaction to the ring', () => {
    const reaction = { rel_type: 'm.annotation', event_id: RING, key: 'x' };
    expect(isOwnDecline(event('m.reaction', ME, reaction), ME, RING)).toBe(false);
  });
});

describe('isRingOver', () => {
  it('ends when everyone left, or when we joined on another device', () => {
    expect(isRingOver([], ME)).toBe(true);
    expect(isRingOver([{ userId: '@bob:example.org' }, { userId: ME }], ME)).toBe(true);
    expect(isRingOver([{ userId: '@bob:example.org' }], ME)).toBe(false);
  });
});

describe('wasRingSettled', () => {
  const BOB = '@bob:example.org';
  const member = (sender: string, ts: number, inCall: boolean) =>
    new MatrixEvent({
      type: 'org.matrix.msc3401.call.member',
      sender,
      state_key: `_${sender}_DEVICE_m.call`,
      origin_server_ts: ts,
      content: inCall ? { application: 'm.call', call_id: '' } : {},
    });
  const settled = (members: MatrixEvent[], timeline: MatrixEvent[] = []) =>
    wasRingSettled(
      {
        findEventById: () => new MatrixEvent({ event_id: RING, origin_server_ts: 100 }),
        currentState: { getStateEvents: () => members },
        getLiveTimeline: () => ({ getEvents: () => timeline }),
      } as unknown as Room,
      ME,
      BOB,
      RING,
    );

  it('still rings while the caller waits', () => {
    expect(settled([member(BOB, 99, true)])).toBe(false);
  });

  it('is over when the caller has left', () => {
    expect(settled([member(BOB, 110, false)])).toBe(true);
  });

  it('is over when we answered elsewhere, not when an old membership was left behind', () => {
    expect(settled([member(BOB, 99, true), member(ME, 110, true)])).toBe(true);
    expect(settled([member(BOB, 99, true), member(ME, 50, true)])).toBe(false);
  });

  it('is over when we declined, for one from the notification of a closed app', () => {
    const decline = event('org.matrix.msc4310.rtc.decline', ME, toRing);
    expect(settled([member(BOB, 99, true)], [decline])).toBe(true);
  });
});
