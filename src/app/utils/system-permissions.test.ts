import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSystemPermissionStatus, isBlockedAfterRefusal } from './system-permissions';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), isAndroid: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('./platform', () => ({ isAndroid: mocks.isAndroid }));

describe('system permissions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.isAndroid.mockResolvedValue(true);
  });

  it('is blocked once Android will not show the dialog again', async () => {
    mocks.invoke.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await isBlockedAfterRefusal('microphone')).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith('plugin:system-permissions|get_status', {
      permission: 'microphone',
    });
  });

  it('is not blocked after a first refusal, or once granted', async () => {
    mocks.invoke.mockResolvedValueOnce({ granted: false, canAskAgain: true });
    expect(await isBlockedAfterRefusal('camera')).toBe(false);
    mocks.invoke.mockResolvedValueOnce({ granted: true, canAskAgain: false });
    expect(await isBlockedAfterRefusal('camera')).toBe(false);
  });

  it('is not blocked where the shell cannot say', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mocks.invoke.mockRejectedValue(new Error('plugin not found'));
    expect(await isBlockedAfterRefusal('location')).toBe(false);
  });

  it('asks nothing outside Android', async () => {
    mocks.isAndroid.mockResolvedValue(false);
    expect(await getSystemPermissionStatus('microphone')).toBeUndefined();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
