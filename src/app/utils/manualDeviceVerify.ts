import { MatrixClient } from 'matrix-js-sdk';

export enum ManualVerifyResult {
  Verified = 'verified',
  AlreadyVerified = 'already_verified',
}

/** Why a manual verification was refused; the message is shown as is. */
export class ManualVerifyError extends Error {}

/**
 * Cross-signs one of our own devices after checking its fingerprint (its
 * ed25519 key), as Element's /verify does. The check is the whole point: the
 * fingerprint must have come from the device itself, not from the server.
 *
 * Cross-signing needs this device's self-signing key, which a device that is
 * not verified itself does not have.
 */
export const verifyOwnDevice = async (
  mx: MatrixClient,
  deviceId: string,
  fingerprint: string,
): Promise<ManualVerifyResult> => {
  const crypto = mx.getCrypto();
  if (!crypto) {
    throw new ManualVerifyError('Encryption is not available on this device.');
  }

  const userId = mx.getSafeUserId();
  const devices = await crypto.getUserDeviceInfo([userId], true);
  const device = devices.get(userId)?.get(deviceId);
  if (!device) {
    throw new ManualVerifyError(`You have no device with the ID ${deviceId}.`);
  }

  const actual = device.getFingerprint();
  const status = await crypto.getDeviceVerificationStatus(userId, deviceId);
  if (status?.isVerified()) {
    if (actual === fingerprint) {
      return ManualVerifyResult.AlreadyVerified;
    }
    throw new ManualVerifyError(
      `The fingerprint does not match, but ${deviceId} is already verified. Nothing was changed.`,
    );
  }

  if (actual !== fingerprint) {
    throw new ManualVerifyError(
      `The fingerprint you gave (${fingerprint}) does not match the one of ${deviceId} (${actual ?? 'none'}). Nothing was changed.`,
    );
  }

  // Without this check the rust backend answers "the signing key is missing
  // from the object that signed the message".
  const signing = await crypto.getCrossSigningStatus();
  if (!signing.privateKeysCachedLocally.selfSigningKey) {
    throw new ManualVerifyError(
      'This device cannot verify other devices yet: verify it first, or turn on Device Verification in Settings › Devices.',
    );
  }

  await crypto.crossSignDevice(deviceId);
  return ManualVerifyResult.Verified;
};
