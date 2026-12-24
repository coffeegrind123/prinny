import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('observePermission', () => {
  beforeEach(() => {
    // usePermission.ts asks the platform once at import.
    vi.stubGlobal('window', {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not throw where there is no Permissions API', async () => {
    // Android WebView has no navigator.permissions. Thrown from an effect, that
    // replaced Settings > Notifications, and the whole app, with the error page.
    vi.stubGlobal('navigator', {});
    const { observePermission } = await import('./usePermission');
    const onState = vi.fn();

    expect(() => observePermission('notifications', onState)()).not.toThrow();
    expect(onState).not.toHaveBeenCalled();
  });

  it('reports the current state and every change until it is stopped', async () => {
    const status = Object.assign(new EventTarget(), { state: 'prompt' as PermissionState });
    vi.stubGlobal('navigator', { permissions: { query: async () => status } });
    const { observePermission } = await import('./usePermission');
    const onState = vi.fn();

    const stop = observePermission('notifications', onState);
    await vi.waitFor(() => expect(onState).toHaveBeenLastCalledWith('prompt'));

    status.state = 'granted';
    status.dispatchEvent(new Event('change'));
    expect(onState).toHaveBeenLastCalledWith('granted');

    stop();
    status.dispatchEvent(new Event('change'));
    expect(onState).toHaveBeenCalledTimes(2);
  });
});
