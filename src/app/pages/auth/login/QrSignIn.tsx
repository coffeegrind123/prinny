import { useCallback, useMemo, useState } from 'react';
import { Button, Text } from 'folds';
import { QrCode } from 'lucide-react';
import { createClient } from 'matrix-js-sdk';
import { useNavigate } from 'react-router-dom';
import { useSpecVersions } from '../../../hooks/useSpecVersions';
import { useAutoDiscoveryInfo } from '../../../hooks/useAutoDiscoveryInfo';
import { QrLoginPrompt } from '../../../components/qr-login';
import { MSC4108_FEATURE, QrIntent, QrSignInResult } from '../../../utils/qrLogin';
import { completeSignIn } from '../../../../client/accountSwitch';
import { setPendingQrSecrets } from '../../../../client/qrLoginSecrets';
import {
  deleteAfterLoginRedirectPath,
  getAfterLoginRedirectPath,
} from '../../afterLoginRedirectPath';
import { getHomePath } from '../../pathUtils';

/**
 * Store the session a sign in with QR made. The token response names no user, so ask the server
 * whose token it is; the device ID is the one this device chose for the grant. True when the app
 * reloads into an account that was already here.
 */
const storeQrSession = async (result: QrSignInResult): Promise<boolean> => {
  const { homeserverUrl, accessToken, refreshToken, clientId, deviceId, secrets } = result;
  const whoami = await createClient({ baseUrl: homeserverUrl, accessToken }).whoami();
  if (whoami.device_id && whoami.device_id !== deviceId) {
    throw new Error(`The server signed in device ${whoami.device_id}, not ${deviceId}`);
  }
  const reloading = await completeSignIn(
    accessToken,
    deviceId,
    whoami.user_id,
    homeserverUrl,
    refreshToken ? { clientId, refreshToken } : undefined,
  );
  if (secrets && !reloading) setPendingQrSecrets(whoami.user_id, deviceId, secrets);
  return reloading;
};

/**
 * "Sign in with QR code" on the login page, when the chosen homeserver runs an MSC4108
 * rendezvous. The account itself may be on another server: the other device names it.
 */
export function QrSignIn() {
  const versions = useSpecVersions();
  const baseUrl = useAutoDiscoveryInfo()['m.homeserver'].base_url;
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rendezvousClient = useMemo(() => createClient({ baseUrl }), [baseUrl]);

  const handleSignedIn = useCallback(
    async (result: QrSignInResult) => {
      if (await storeQrSession(result)) return;
      const redirect = getAfterLoginRedirectPath();
      deleteAfterLoginRedirectPath();
      navigate(redirect ?? getHomePath(), { replace: true });
    },
    [navigate],
  );

  if (!versions.unstable_features?.[MSC4108_FEATURE]) return null;

  return (
    <>
      <Button
        type="button"
        variant="Secondary"
        fill="Soft"
        size="500"
        before={<QrCode size={18} aria-hidden />}
        onClick={() => setOpen(true)}
      >
        <Text as="span" size="B500">
          Sign in with QR code
        </Text>
      </Button>
      {open && (
        <QrLoginPrompt
          intent={QrIntent.SignIn}
          client={rendezvousClient}
          onSignedIn={handleSignedIn}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
