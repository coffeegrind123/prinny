import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientWidgetApi } from 'matrix-widget-api';
import { CallControl, CallControlEvent } from './CallControl';
import { CallControlState } from './CallControlState';
import { ElementMediaStateDetail, ElementWidgetActions } from './types';

const mocks = vi.hoisted(() => ({ getSystemPermissionStatus: vi.fn() }));
vi.mock('../../utils/system-permissions', () => mocks);
const agent = vi.hoisted(() => ({ mobileOrTablet: vi.fn(() => false) }));
vi.mock('../../utils/user-agent', async (original) => ({
  ...(await original<typeof import('../../utils/user-agent')>()),
  ...agent,
}));

// CallControl watches Element Call's DOM; node has no MutationObserver.
class NoopObserver {
  observe() {
    return undefined;
  }

  disconnect() {
    return undefined;
  }
}

const original = globalThis.MutationObserver;
beforeAll(() => {
  globalThis.MutationObserver = NoopObserver as unknown as typeof MutationObserver;
});
afterAll(() => {
  globalThis.MutationObserver = original;
});

const setup = (state: CallControlState, screenshareOn = false) => {
  const audio = [{ muted: false }, { muted: false }];
  const screenshareButton = {
    getAttribute: () => (screenshareOn ? 'primary' : 'secondary'),
    click: vi.fn(),
  };
  const document = {
    querySelectorAll: (sel: string) => (sel === 'audio' ? audio : []),
    querySelector: (sel: string) =>
      sel === '[data-testid="incall_screenshare"]' ? screenshareButton : null,
  };
  const sent: unknown[] = [];
  const call = {
    transport: {
      send: vi.fn(
        async (action: string, data: { audio_enabled: boolean; video_enabled: boolean }) => {
          expect(action).toBe(ElementWidgetActions.DeviceMute);
          sent.push(data);
          // Element Call answers with the media state it applied, in a later
          // postMessage.
          setTimeout(() =>
            control.onMediaState(
              new CustomEvent<ElementMediaStateDetail>('x', {
                detail: { data } as ElementMediaStateDetail,
              }),
            ),
          );
          return {};
        },
      ),
    },
  } as unknown as ClientWidgetApi;
  const iframe = { contentDocument: document } as unknown as HTMLIFrameElement;
  // Read by the mock above only after a timeout, so it exists by then.
  const control = new CallControl(state, call, iframe);
  return { control, audio, sent, screenshareButton };
};

describe('CallControl hold', () => {
  it('turns everything off and back to how it was', async () => {
    const { control, audio, sent } = setup(new CallControlState(true, true, true));
    const userToggles = vi.fn();
    control.on('user_toggle', userToggles);

    await expect(control.hold()).resolves.toBe(true);
    expect(control.onHold).toBe(true);
    expect(control.microphone).toBe(false);
    expect(control.video).toBe(false);
    expect(control.sound).toBe(false);
    expect(audio.every((el) => el.muted)).toBe(true);
    expect(sent).toEqual([{ audio_enabled: false, video_enabled: false }]);

    await expect(control.unhold()).resolves.toBe(true);
    expect(control.onHold).toBe(false);
    expect(control.microphone).toBe(true);
    expect(control.video).toBe(true);
    expect(control.sound).toBe(true);
    expect(audio.every((el) => !el.muted)).toBe(true);
    expect(sent[1]).toEqual({ audio_enabled: true, video_enabled: true });

    // Hold is not the user choosing to mute: the saved preference is untouched.
    expect(userToggles).not.toHaveBeenCalled();
  });

  it('restores a muted microphone as muted', async () => {
    const { control } = setup(new CallControlState(false, false, true));
    await control.hold();
    await control.unhold();
    expect(control.microphone).toBe(false);
    expect(control.video).toBe(false);
    expect(control.sound).toBe(true);
  });

  it('stops a screen share', async () => {
    const { control, screenshareButton } = setup(
      new CallControlState(true, false, true, true),
      true,
    );
    await control.hold();
    expect(screenshareButton.click).toHaveBeenCalledTimes(1);
  });

  it('refuses to hold twice or unhold when not held', async () => {
    const { control } = setup(new CallControlState(true, false, true));
    await expect(control.unhold()).resolves.toBe(false);
    await control.hold();
    await expect(control.hold()).resolves.toBe(false);
    await control.unhold();
    expect(control.microphone).toBe(true);
  });
});

describe('CallControl capture failures', () => {
  const sendsOnly = (
    state: CallControlState,
    getUserMedia: (constraints: MediaStreamConstraints) => Promise<unknown>,
  ) => {
    const mediaDevices = { getUserMedia };
    const send = vi.fn(async (_action: string, _data: unknown) => ({}));
    const call = { transport: { send } } as unknown as ClientWidgetApi;
    const iframe = {
      contentDocument: { querySelectorAll: () => [], querySelector: () => null },
      contentWindow: { navigator: { mediaDevices } },
    } as unknown as HTMLIFrameElement;
    const control = new CallControl(state, call, iframe);
    control.watchCapture();
    const refused = vi.fn();
    control.on(CallControlEvent.CaptureRefused, refused);
    const capture = (constraints: MediaStreamConstraints) =>
      (mediaDevices.getUserMedia as (c: MediaStreamConstraints) => Promise<unknown>)(constraints);
    return { control, send, refused, capture };
  };
  const failWith = (name: string) => async () => {
    throw new DOMException('no', name);
  };
  const sentStates = (send: ReturnType<typeof vi.fn>) => send.mock.calls.map(([, data]) => data);

  beforeEach(() => {
    mocks.getSystemPermissionStatus.mockReset().mockResolvedValue(undefined);
  });

  it('shows the microphone off when it was refused while joining', async () => {
    const { control, send, refused, capture } = sendsOnly(
      new CallControlState(true, false, true),
      failWith('NotAllowedError'),
    );
    await expect(capture({ audio: { echoCancellation: true } })).rejects.toThrow();

    await vi.waitFor(() => expect(refused).toHaveBeenCalledWith(['microphone']));
    expect(control.microphone).toBe(false);
    expect(sentStates(send)).toEqual([{ audio_enabled: false, video_enabled: false }]);
  });

  it('answers a toggle the widget never answers', async () => {
    const { control, capture } = sendsOnly(
      new CallControlState(true, false, true),
      failWith('NotAllowedError'),
    );
    const toggled = control.toggleVideo();
    await expect(capture({ video: true })).rejects.toThrow();

    await toggled;
    expect(control.video).toBe(false);
    expect(control.microphone).toBe(true);
  });

  it('keeps an allowed microphone when only the camera was refused', async () => {
    mocks.getSystemPermissionStatus.mockImplementation(async (source: string) => ({
      granted: source === 'microphone',
      canAskAgain: false,
    }));
    const microphoneOnly = {};
    const { send, refused, capture } = sendsOnly(
      new CallControlState(true, true, true),
      async (constraints) => {
        if (constraints.video) throw new DOMException('no', 'NotAllowedError');
        return microphoneOnly;
      },
    );
    await expect(capture({ audio: true, video: true })).resolves.toBe(microphoneOnly);

    expect(refused).toHaveBeenCalledWith(['camera']);
    expect(sentStates(send)).toEqual([{ audio_enabled: true, video_enabled: false }]);
  });

  it('turns both off when both were refused', async () => {
    const { control, refused, capture } = sendsOnly(
      new CallControlState(true, true, true),
      failWith('NotAllowedError'),
    );
    await expect(capture({ audio: true, video: true })).rejects.toThrow();

    expect(refused).toHaveBeenCalledWith(['microphone', 'camera']);
    expect(control.microphone).toBe(false);
    expect(control.video).toBe(false);
  });

  it('answers the toggle, and blames no permission, when the device is busy', async () => {
    const { control, refused, capture } = sendsOnly(
      new CallControlState(true, false, true),
      failWith('NotReadableError'),
    );
    const toggled = control.toggleVideo();
    await expect(capture({ video: true })).rejects.toThrow();

    await toggled;
    expect(control.microphone).toBe(true);
    expect(refused).not.toHaveBeenCalled();
  });

  it('does not put the same question to the user twice for one attempt', async () => {
    // LiveKit retries a failed capture at once, with a looser device match.
    const ask = vi.fn(failWith('NotAllowedError'));
    const { refused, capture } = sendsOnly(new CallControlState(true, false, true), ask);
    await expect(capture({ audio: { deviceId: { exact: 'a' } } })).rejects.toThrow();
    await expect(capture({ audio: { deviceId: 'a' } })).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(refused).toHaveBeenCalledTimes(1);

    // The other device is another question.
    await expect(capture({ video: true })).rejects.toThrow();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('asks again when the user tries again later', async () => {
    vi.useFakeTimers();
    try {
      const ask = vi.fn(failWith('NotAllowedError'));
      const { capture } = sendsOnly(new CallControlState(true, false, true), ask);
      await expect(capture({ audio: true })).rejects.toThrow();
      vi.advanceTimersByTime(1000);
      await expect(capture({ audio: true })).rejects.toThrow();
      expect(ask).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the camera of a hidden phone app once it is back', async () => {
    const page = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
    vi.stubGlobal('document', page);
    agent.mobileOrTablet.mockReturnValue(true);
    try {
      const open = vi.fn(async () => ({}));
      const { capture } = sendsOnly(new CallControlState(true, true, true), open);
      await capture({ audio: true });
      expect(open).toHaveBeenCalledTimes(1);

      const camera = capture({ video: true });
      await Promise.resolve();
      expect(open).toHaveBeenCalledTimes(1);

      page.visibilityState = 'visible';
      page.dispatchEvent(new Event('visibilitychange'));
      await camera;
      expect(open).toHaveBeenCalledTimes(2);
    } finally {
      agent.mobileOrTablet.mockReturnValue(false);
      vi.unstubAllGlobals();
    }
  });

  it('leaves a capture that works alone', async () => {
    const stream = {};
    const { send, refused, capture } = sendsOnly(
      new CallControlState(true, true, true),
      async () => stream,
    );
    await expect(capture({ audio: true })).resolves.toBe(stream);
    expect(send).not.toHaveBeenCalled();
    expect(refused).not.toHaveBeenCalled();
  });
});
