import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(async () => undefined) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke, addPluginListener: vi.fn() }));

const { holdForegroundMicrophone } = await import('./mobile-push');

const sent = () =>
  (mocks.invoke.mock.calls as unknown as [string, { active: boolean }][]).map(
    ([, { active }]) => active,
  );

describe('holdForegroundMicrophone', () => {
  beforeEach(() => mocks.invoke.mockClear());

  it('stays on for a call when a voice message in it ends', () => {
    const endCall = holdForegroundMicrophone();
    const endRecording = holdForegroundMicrophone();
    endRecording();
    expect(sent()).toEqual([true]);
    endCall();
    expect(sent()).toEqual([true, false]);
  });

  it('counts a second release of the same hold once', () => {
    const endCall = holdForegroundMicrophone();
    const endRecording = holdForegroundMicrophone();
    endRecording();
    endRecording();
    expect(sent()).toEqual([true]);
    endCall();
  });
});
