import { useCallback } from 'react';
import { FocusTrap } from '../../../components/focus-trap';
import {
  Box,
  Button,
  Header,
  Icon,
  IconButton,
  Icons,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Spinner,
  Text,
  color,
  config,
} from 'folds';
import { Dialog, DialogActions, DialogTitle } from '../../../components/dialog';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { AsyncStatus, useAsyncCallback } from '../../../hooks/useAsyncCallback';
import { stopPropagation } from '../../../utils/keyboard';
import { errorMessage } from '../../../utils/errorMessage';
import { ManualVerifyResult, verifyOwnDevice } from '../../../utils/manualDeviceVerify';

type VerifyDevicePromptProps = {
  deviceId: string;
  fingerprint: string;
  requestClose: () => void;
};

/**
 * /verify: asks before cross-signing, because a verified device can read and
 * send messages as you, and "paste this command" is a known scam.
 */
export function VerifyDevicePrompt({
  deviceId,
  fingerprint,
  requestClose,
}: VerifyDevicePromptProps) {
  const mx = useMatrixClient();

  const [verifyState, verify] = useAsyncCallback<ManualVerifyResult, Error, []>(
    useCallback(() => verifyOwnDevice(mx, deviceId, fingerprint), [mx, deviceId, fingerprint]),
  );
  const busy = verifyState.status === AsyncStatus.Loading;
  const done = verifyState.status === AsyncStatus.Success;

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: requestClose,
            clickOutsideDeactivates: true,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Dialog variant="Surface">
            <Header
              style={{
                padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
                borderBottomWidth: config.borderWidth.B300,
              }}
              variant="Surface"
              size="500"
            >
              <Box grow="Yes">
                <DialogTitle size="H4">Verify Device Manually</DialogTitle>
              </Box>
              <IconButton size="300" onClick={requestClose} radii="300" aria-label="Close">
                <Icon src={Icons.Cross} />
              </IconButton>
            </Header>
            <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
              <Box direction="Column" gap="200">
                <Text priority="400">
                  This lets the device <b>{deviceId}</b> read and send messages as you.
                </Text>
                <Text priority="400" style={{ color: color.Critical.Main }}>
                  <b>
                    If someone told you to paste this command, you are most likely being scammed.
                  </b>
                </Text>
                <Text size="T300" priority="300" style={{ overflowWrap: 'anywhere' }}>
                  Fingerprint: <code>{fingerprint}</code>
                </Text>
                {verifyState.status === AsyncStatus.Error && (
                  <Text style={{ color: color.Critical.Main }} size="T300">
                    {errorMessage(verifyState.error)}
                  </Text>
                )}
                {done && (
                  <Text style={{ color: color.Success.Main }} size="T300">
                    {verifyState.data === ManualVerifyResult.Verified
                      ? `${deviceId} is now verified.`
                      : `${deviceId} was already verified.`}
                  </Text>
                )}
              </Box>
              {done ? (
                <Button variant="Secondary" fill="Soft" onClick={requestClose}>
                  <Text size="B400">Close</Text>
                </Button>
              ) : (
                <DialogActions onCancel={requestClose}>
                  <Button
                    variant="Critical"
                    onClick={() => {
                      if (!busy) verify().catch(() => undefined);
                    }}
                    before={
                      busy ? <Spinner fill="Solid" variant="Critical" size="200" /> : undefined
                    }
                    aria-disabled={busy}
                  >
                    <Text size="B400">{busy ? 'Verifying...' : 'Verify'}</Text>
                  </Button>
                </DialogActions>
              )}
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
