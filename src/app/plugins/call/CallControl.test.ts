import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ClientWidgetApi } from 'matrix-widget-api';
import { CallControl } from './CallControl';
import { CallControlState } from './CallControlState';
import { ElementMediaStateDetail, ElementWidgetActions } from './types';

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
