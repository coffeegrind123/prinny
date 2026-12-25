import { describe, expect, it, vi } from 'vitest';
import { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk';
import { declineRing, isOwnDecline, isRingOver } from './ring';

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
