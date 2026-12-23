import { describe, expect, it } from 'vitest';
import { Presence, withChosenPresence } from './presence';

describe('withChosenPresence', () => {
  const online = { presence: Presence.Online, active: true, status: 'busy', lastActiveTs: 5 };

  it('shows what was picked, whatever the server says, and keeps the status', () => {
    expect(withChosenPresence(online, Presence.Unavailable)).toEqual({
      presence: Presence.Unavailable,
      active: false,
      status: 'busy',
      lastActiveTs: 5,
    });
  });

  it('shows it without a report too', () => {
    expect(withChosenPresence(undefined, Presence.Offline)?.presence).toBe(Presence.Offline);
    const never = { presence: Presence.Offline, active: false, lastActiveTs: 0 };
    expect(withChosenPresence(never, Presence.Unavailable)?.lastActiveTs).toBeUndefined();
  });

  it('shows online at once, while the server still says away', () => {
    const away = { presence: Presence.Unavailable, active: false, lastActiveTs: 5 };
    expect(withChosenPresence(away, Presence.Online)).toMatchObject({
      presence: Presence.Online,
      active: true,
    });
  });

  it('leaves the report alone when online was picked', () => {
    expect(withChosenPresence(online, Presence.Online)).toBe(online);
    expect(withChosenPresence(undefined, Presence.Online)).toBeUndefined();
  });
});
