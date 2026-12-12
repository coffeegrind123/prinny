import { describe, expect, it } from 'vitest';
import { MatrixEvent, User } from 'matrix-js-sdk';
import { getPresenceStatus } from './useUserPresence';

const presenceEvent = (content: Record<string, unknown>) =>
  new MatrixEvent({ type: 'm.presence', sender: '@a:x.org', content });

describe('getPresenceStatus', () => {
  it('drops a status message the newest presence event no longer carries', () => {
    const user = new User('@a:x.org');
    user.setPresenceEvent(presenceEvent({ presence: 'online', status_msg: 'lunch' }));
    expect(getPresenceStatus(user)).toBe('lunch');

    // Servers omit an empty status_msg; the SDK keeps the old one in that case.
    user.setPresenceEvent(presenceEvent({ presence: 'online' }));
    expect(getPresenceStatus(user)).toBeUndefined();
  });

  it('treats an empty status message as none', () => {
    const user = new User('@a:x.org');
    user.setPresenceEvent(presenceEvent({ presence: 'online', status_msg: '' }));
    expect(getPresenceStatus(user)).toBeUndefined();
  });
});
