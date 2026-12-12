import { describe, expect, it, vi } from 'vitest';
import type { MatrixClient } from 'matrix-js-sdk';
import type { CryptoApi } from 'matrix-js-sdk/lib/crypto-api';
import { resetIdentityKeepingRecovery } from './resetIdentity';

const setup = (bootstrap: () => Promise<void>) => {
  let defaultKey: string | null = 'old';
  const defaultsSeen: (string | null)[] = [];
  const mx = {
    secretStorage: {
      getDefaultKeyId: vi.fn(async () => defaultKey),
      setDefaultKeyId: vi.fn(async (id: string | null) => {
        defaultKey = id;
      }),
    },
  } as unknown as MatrixClient;
  const crypto = {
    bootstrapCrossSigning: vi.fn(async () => {
      // The SDK writes the new identity into the default secret storage when there is one,
      // which needs that storage's key.
      defaultsSeen.push(defaultKey);
      await bootstrap();
    }),
  } as unknown as CryptoApi;
  return { mx, crypto, defaultsSeen, getDefault: () => defaultKey };
};

describe('resetIdentityKeepingRecovery', () => {
  it('resets the identity with no default secret storage, so the old key is not needed', async () => {
    const t = setup(async () => undefined);
    await resetIdentityKeepingRecovery(t.mx, t.crypto, vi.fn());
    expect(t.defaultsSeen).toEqual([null]);
    expect(t.crypto.bootstrapCrossSigning).toHaveBeenCalledWith(
      expect.objectContaining({ setupNewCrossSigning: true }),
    );
  });

  it('puts the old recovery back when the password is refused or cancelled', async () => {
    const t = setup(async () => {
      throw new Error('cancelled');
    });
    await expect(resetIdentityKeepingRecovery(t.mx, t.crypto, vi.fn())).rejects.toThrow(
      'cancelled',
    );
    expect(t.getDefault()).toBe('old');
  });
});
