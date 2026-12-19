import { afterEach, describe, expect, it, vi } from 'vitest';
import { routeMediaElement, setAudioOutput } from './audioOutput';

// A stand-in for an HTMLMediaElement with setSinkId: the unit tests run in
// node, without a DOM.
const fakeElement = (sinkId = '', fail?: (id: string) => boolean) => {
  const el = {
    sinkId,
    setSinkId: vi.fn(async (id: string) => {
      if (fail?.(id)) throw new DOMException('gone', 'NotFoundError');
      el.sinkId = id;
    }),
  };
  return el;
};

const route = (el: ReturnType<typeof fakeElement>) =>
  routeMediaElement(el as unknown as HTMLMediaElement);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  setAudioOutput('');
  vi.restoreAllMocks();
});

describe('routeMediaElement', () => {
  it('points an element at the chosen speaker', async () => {
    setAudioOutput('spk');
    const el = fakeElement();
    route(el);
    await settle();
    expect(el.sinkId).toBe('spk');
  });

  it('leaves an element that is already there alone', () => {
    setAudioOutput('spk');
    const el = fakeElement('spk');
    route(el);
    expect(el.setSinkId).not.toHaveBeenCalled();
  });

  it('falls back to the system default when the speaker is gone', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setAudioOutput('unplugged');
    const el = fakeElement('old', (id) => id === 'unplugged');
    route(el);
    await settle();
    expect(el.setSinkId).toHaveBeenLastCalledWith('');
    expect(el.sinkId).toBe('');
  });

  it('does nothing on an engine without setSinkId', () => {
    setAudioOutput('spk');
    expect(() => routeMediaElement({} as HTMLMediaElement)).not.toThrow();
  });
});
