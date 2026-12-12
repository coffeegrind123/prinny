import { afterEach, describe, expect, it, vi } from 'vitest';
import { showBrowserNotification } from './desktop-notifications';

describe('showBrowserNotification', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns undefined instead of throwing where the constructor is illegal', () => {
    // Chrome on Android grants the permission but refuses `new Notification()`
    // with "TypeError: Illegal constructor" (crbug 40415865). Thrown from the
    // invite effect, that unmounted the whole client.
    const Illegal = vi.fn(() => {
      throw new TypeError("Failed to construct 'Notification': Illegal constructor.");
    });
    vi.stubGlobal('window', { Notification: Illegal });

    expect(() => showBrowserNotification('Invitation', { body: 'x' })).not.toThrow();
    expect(showBrowserNotification('Invitation', { body: 'x' })).toBeUndefined();
  });

  it('returns the notification where the constructor works', () => {
    const made = { close: vi.fn() };
    const Works = vi.fn(function construct() {
      return made;
    });
    vi.stubGlobal('window', { Notification: Works });

    expect(showBrowserNotification('Hi', { body: 'there' })).toBe(made);
    expect(Works).toHaveBeenCalledWith('Hi', { body: 'there' });
  });

  it('returns undefined without the Notification API', () => {
    vi.stubGlobal('window', {});
    expect(showBrowserNotification('Hi')).toBeUndefined();
  });
});
