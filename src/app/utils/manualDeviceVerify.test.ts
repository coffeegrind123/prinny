import { describe, expect, it, vi } from 'vitest';
import { MatrixClient } from 'matrix-js-sdk';
import { ManualVerifyError, ManualVerifyResult, verifyOwnDevice } from './manualDeviceVerify';

const USER = '@alice:example.org';
const DEVICE = 'OTHERDEV';
const KEY = 'q9gK0kGbTRVf8nFu';

const client = (
  opts: { hasDevice?: boolean; verified?: boolean; crypto?: boolean; canSign?: boolean } = {},
) => {
  const { hasDevice = true, verified = false, crypto = true, canSign = true } = opts;
  const crossSignDevice = vi.fn().mockResolvedValue(undefined);
  const getUserDeviceInfo = vi
    .fn()
    .mockResolvedValue(
      new Map([[USER, new Map(hasDevice ? [[DEVICE, { getFingerprint: () => KEY }]] : [])]]),
    );
  const mx = {
    getSafeUserId: () => USER,
    getCrypto: () =>
      crypto
        ? {
            getUserDeviceInfo,
            getDeviceVerificationStatus: vi.fn().mockResolvedValue({ isVerified: () => verified }),
            crossSignDevice,
            getCrossSigningStatus: vi.fn().mockResolvedValue({
              privateKeysCachedLocally: { selfSigningKey: canSign },
            }),
          }
        : undefined,
  } as unknown as MatrixClient;
  return { mx, crossSignDevice, getUserDeviceInfo };
};

describe('verifyOwnDevice', () => {
  it('cross-signs the device when the fingerprint matches', async () => {
    const { mx, crossSignDevice, getUserDeviceInfo } = client();
    await expect(verifyOwnDevice(mx, DEVICE, KEY)).resolves.toBe(ManualVerifyResult.Verified);
    expect(crossSignDevice).toHaveBeenCalledWith(DEVICE);
    // Fresh from the server, not a cached list that may predate the device.
    expect(getUserDeviceInfo).toHaveBeenCalledWith([USER], true);
  });

  it('refuses a fingerprint that does not match, signing nothing', async () => {
    const { mx, crossSignDevice } = client();
    await expect(verifyOwnDevice(mx, DEVICE, 'wrong')).rejects.toBeInstanceOf(ManualVerifyError);
    expect(crossSignDevice).not.toHaveBeenCalled();
  });

  it('reports an already verified device without signing it again', async () => {
    const { mx, crossSignDevice } = client({ verified: true });
    await expect(verifyOwnDevice(mx, DEVICE, KEY)).resolves.toBe(
      ManualVerifyResult.AlreadyVerified,
    );
    await expect(verifyOwnDevice(mx, DEVICE, 'wrong')).rejects.toThrow(/already verified/);
    expect(crossSignDevice).not.toHaveBeenCalled();
  });

  it('refuses an unknown device', async () => {
    const { mx, crossSignDevice } = client({ hasDevice: false });
    await expect(verifyOwnDevice(mx, DEVICE, KEY)).rejects.toThrow(/no device with the ID/);
    expect(crossSignDevice).not.toHaveBeenCalled();
  });

  it('says so when this device cannot sign, instead of the backend error', async () => {
    const { mx, crossSignDevice } = client({ canSign: false });
    await expect(verifyOwnDevice(mx, DEVICE, KEY)).rejects.toThrow(/cannot verify other devices/);
    expect(crossSignDevice).not.toHaveBeenCalled();
  });

  it('refuses without crypto', async () => {
    const { mx } = client({ crypto: false });
    await expect(verifyOwnDevice(mx, DEVICE, KEY)).rejects.toBeInstanceOf(ManualVerifyError);
  });
});
