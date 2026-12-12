import type { MatrixClient, UIAuthCallback } from 'matrix-js-sdk';
import type { CryptoApi } from 'matrix-js-sdk/lib/crypto-api';

/**
 * Makes a new encryption identity before any secret storage is replaced. The identity step asks
 * for the account password; a refused or cancelled prompt must leave the existing recovery key
 * working, so it goes first.
 *
 * js-sdk's resetCrossSigning writes the new keys into the current default secret storage before
 * uploading them, which needs that storage's key: the one a user resetting because they lost it
 * does not have (the write throws, and the reset could never succeed). With no default key it
 * skips that write; bootstrapSecretStorage then stores the new keys in the new storage. A failure
 * puts the old default back, so the old recovery key still opens what it did.
 */
export const resetIdentityKeepingRecovery = async (
  mx: MatrixClient,
  crypto: CryptoApi,
  authUploadDeviceSigningKeys: UIAuthCallback<void>,
): Promise<void> => {
  const oldDefault = await mx.secretStorage.getDefaultKeyId();
  if (oldDefault) {
    await mx.secretStorage.setDefaultKeyId(null);
  }
  try {
    await crypto.bootstrapCrossSigning({ authUploadDeviceSigningKeys, setupNewCrossSigning: true });
  } catch (err) {
    if (oldDefault) {
      await mx.secretStorage.setDefaultKeyId(oldDefault).catch((restoreErr) => {
        console.warn('[recovery] could not restore the previous secret storage key', restoreErr);
      });
    }
    throw err;
  }
};
