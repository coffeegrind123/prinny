import type { MatrixClient } from 'matrix-js-sdk';
import { importCheckedSecretsBundle } from '../app/utils/identityKeyFile';

/**
 * The secrets bundle a sign in with QR received from the other device, held until this device's
 * crypto store exists to take it.
 *
 * Memory only, on purpose: the bundle is the account's cross-signing private keys and the backup
 * key. If the page reloads before the client starts, it is lost, and the device is verified the
 * usual way (another device, or the recovery key) as after any other sign-in.
 */
type Pending = { userId: string; deviceId: string; secrets: unknown };

let pending: Pending | undefined;

export const setPendingQrSecrets = (userId: string, deviceId: string, secrets: unknown): void => {
  pending = { userId, deviceId, secrets };
};

/**
 * Import the bundle into this client, if it is the session the bundle was received for. Never
 * throws: a bundle that does not match the account's published identity is logged and dropped,
 * and the device stays unverified.
 */
export const importPendingQrSecrets = async (mx: MatrixClient): Promise<void> => {
  const held = pending;
  if (!held) return;
  pending = undefined;
  if (held.userId !== mx.getUserId() || held.deviceId !== mx.getDeviceId()) return;

  const crypto = mx.getCrypto();
  if (!crypto) {
    console.error('[qr-login] no crypto on the new client; the secrets were not imported');
    return;
  }
  try {
    await importCheckedSecretsBundle(mx, crypto, held.secrets);
    console.info('[qr-login] identity and backup key imported; this device is cross-signed');
  } catch (err) {
    console.error('[qr-login] the secrets from the other device were not imported:', err);
  }
};
