import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(async () => undefined),
  resolveTauriIconPath: vi.fn(async (): Promise<string | undefined> => undefined),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke, addPluginListener: vi.fn() }));
vi.mock('./desktop-notifications', () => ({ resolveTauriIconPath: mocks.resolveTauriIconPath }));

const { dismissCallNotification, showCallNotification } = await import('./call-notification');

const sent = () => (mocks.invoke.mock.calls as unknown as [string][]).map(([name]) => name);
const SHOW = 'plugin:message-notification|show_call';
const DISMISS = 'plugin:message-notification|dismiss_call';
const call = (expiresIn = 30_000) => ({
  eventId: '$ring',
  roomId: '!room:example.org',
  name: 'Alice',
  video: false,
  silent: false,
  expiresAt: Date.now() + expiresIn,
  icon: { url: 'https://example.org/a.png', homeserver: 'https://example.org' },
});

describe('call notification', () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
    mocks.resolveTauriIconPath.mockReset().mockResolvedValue(undefined);
  });

  it('is not left ringing by a picture that arrives after the call ended', async () => {
    let gotPicture = (_: string | undefined) => {};
    mocks.resolveTauriIconPath.mockReturnValue(
      new Promise((resolve) => {
        gotPicture = resolve;
      }),
    );
    let wanted = true;
    const shown = showCallNotification(call(), () => wanted);
    await vi.waitFor(() => expect(mocks.resolveTauriIconPath).toHaveBeenCalled());
    wanted = false;
    const dismissed = dismissCallNotification();
    gotPicture('/cache/a.png');
    expect(await shown).toBe(false);
    await dismissed;
    expect(sent()).toEqual([DISMISS]);
  });

  it('is dismissed after it was shown, also when both come at once', async () => {
    const shown = showCallNotification(call(), () => true);
    await dismissCallNotification();
    expect(await shown).toBe(true);
    expect(sent()).toEqual([SHOW, DISMISS]);
  });

  it('does not ring for a call that is no longer ringing', async () => {
    expect(await showCallNotification(call(-1), () => true)).toBe(false);
    expect(sent()).toEqual([]);
  });
});
