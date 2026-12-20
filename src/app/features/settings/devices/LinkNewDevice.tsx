import { useEffect, useState } from 'react';
import { Button, Spinner, Text } from 'folds';
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api';
import { SettingTile } from '../../../components/setting-tile';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { QrLoginPrompt } from '../../../components/qr-login';
import { linkNewDeviceSupport, LinkSupport, QrIntent } from '../../../utils/qrLogin';

const DESCRIPTION =
  'Sign in on a phone or another computer by scanning a QR code shown here. The new device is verified and gets your encryption keys, so it can read your encrypted messages right away.';

const UNAVAILABLE: Record<Exclude<LinkSupport, LinkSupport.Available>, string> = {
  [LinkSupport.NoServerSupport]:
    'Your homeserver does not support signing in with a QR code (MSC4108 with the device authorization grant).',
  [LinkSupport.NoIdentityHere]:
    'This device does not hold your cross-signing keys, so it cannot verify a new one. Verify this device first.',
};

export function LinkNewDeviceTile() {
  const mx = useMatrixClient();
  const [support, setSupport] = useState<LinkSupport>();
  const [open, setOpen] = useState(false);

  // Checked again when the dialog closes and whenever our own identity or its trust changes:
  // setting up cross-signing or verifying this device on the same page turns "unavailable" into
  // "available" without a reload.
  useEffect(() => {
    let live = true;
    let run = 0;
    const check = () => {
      run += 1;
      const mine = run;
      linkNewDeviceSupport(mx)
        .then((s) => {
          if (live && mine === run) setSupport(s);
        })
        .catch(() => {
          if (live && mine === run) setSupport(LinkSupport.NoServerSupport);
        });
    };
    const onTrust = (userId: string) => {
      if (userId === mx.getUserId()) {
        check();
      }
    };

    check();
    mx.on(CryptoEvent.KeysChanged, check);
    mx.on(CryptoEvent.UserTrustStatusChanged, onTrust);
    return () => {
      live = false;
      mx.removeListener(CryptoEvent.KeysChanged, check);
      mx.removeListener(CryptoEvent.UserTrustStatusChanged, onTrust);
    };
  }, [mx, open]);

  const available = support === LinkSupport.Available;

  return (
    <>
      <SettingTile
        title="Link New Device"
        description={
          <>
            {DESCRIPTION}
            {support && support !== LinkSupport.Available && (
              <Text as="span" size="T200" style={{ display: 'block', marginTop: 4 }}>
                {UNAVAILABLE[support]}
              </Text>
            )}
          </>
        }
        after={
          <Button
            size="300"
            variant="Secondary"
            fill="Soft"
            radii="300"
            disabled={!available}
            onClick={() => setOpen(true)}
            before={support === undefined ? <Spinner size="100" variant="Secondary" /> : undefined}
          >
            <Text size="B300">Show QR Code</Text>
          </Button>
        }
      />
      {open && <QrLoginPrompt intent={QrIntent.Link} client={mx} onClose={() => setOpen(false)} />}
    </>
  );
}
