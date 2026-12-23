import { MouseEventHandler, useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Chip,
  config,
  Icon,
  Icons,
  Spinner,
  Text,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  IconButton,
  RectCords,
  PopOut,
} from 'folds';
import { Menu, MenuItem } from '../../../components/menu';
import { FocusTrap } from '../../../components/focus-trap';
import { CryptoApi, VerificationRequest } from 'matrix-js-sdk/lib/crypto-api';
import { VerificationStatus } from '../../../hooks/useDeviceVerificationStatus';
import { InfoCard } from '../../../components/info-card';
import { ManualVerificationTile } from '../../../components/ManualVerification';
import { SecretStorageKeyContent } from '../../../../types/matrix/accountData';
import { AsyncState, AsyncStatus, useAsync } from '../../../hooks/useAsyncCallback';
import { useMatrixClient } from '../../../hooks/useMatrixClient';
import { DeviceVerification } from '../../../components/DeviceVerification';
import {
  DeviceVerificationResetOverlay,
  DeviceVerificationSetup,
  SetupMode,
} from '../../../components/DeviceVerificationSetup';
import { TurnOffRecoveryOverlay } from '../../../components/TurnOffRecovery';
import { stopPropagation } from '../../../utils/keyboard';
import { useAuthMetadata } from '../../../hooks/useAuthMetadata';
import { withSearchParam } from '../../../pages/pathUtils';
import { useAccountManagementActions } from '../../../hooks/useAccountManagement';
import { openWebUrl } from '../../../utils/safeUrl';
import { verificationClockWarning } from '../../../utils/clockSkew';
import { useRequestOwnVerification } from '../../../hooks/useRequestOwnVerification';
import { errorMessage } from '../../../utils/errorMessage';

type VerificationStatusBadgeProps = {
  verificationStatus: VerificationStatus;
  otherUnverifiedCount?: number;
};
export function VerificationStatusBadge({
  verificationStatus,
  otherUnverifiedCount,
}: VerificationStatusBadgeProps) {
  if (
    verificationStatus === VerificationStatus.Unknown ||
    typeof otherUnverifiedCount !== 'number'
  ) {
    return <Spinner size="400" variant="Secondary" />;
  }
  if (verificationStatus === VerificationStatus.Unverified) {
    return (
      <Badge variant="Critical" fill="Solid" size="500">
        <Text size="L400">Unverified</Text>
      </Badge>
    );
  }

  if (otherUnverifiedCount > 0) {
    return (
      <Badge variant="Warning" fill="Solid" size="500">
        <Text size="L400">{otherUnverifiedCount} Unverified</Text>
      </Badge>
    );
  }

  return (
    <Badge variant="Success" fill="Solid" size="500">
      <Text size="L400">Verified</Text>
    </Badge>
  );
}

const describeOptions = (canVerifyWithDevice: boolean, canVerifyManually: boolean): string => {
  if (canVerifyWithDevice && canVerifyManually) {
    return 'Verify with another device or verify manually.';
  }
  if (canVerifyWithDevice) return 'Verify with another device.';
  if (canVerifyManually) return 'Start verification from other device or verify manually.';
  return 'No verified device and no recovery key: reset device verification to start over.';
};

function LearnStartVerificationFromOtherDevice({
  canVerifyManually,
}: {
  canVerifyManually: boolean;
}) {
  return (
    <Box direction="Column">
      <Text size="T200">Steps to verify from other device.</Text>
      <Text as="div" size="T200">
        <ul style={{ margin: `${config.space.S100} 0` }}>
          <li>Open your other verified device.</li>
          <li>
            Open <i>Settings</i>.
          </li>
          <li>
            Find this device in <i>Devices/Sessions</i> section.
          </li>
          <li>Initiate verification.</li>
        </ul>
      </Text>
      {canVerifyManually && (
        <Text size="T200">
          If you do not have any verified device press the <i>&quot;Verify Manually&quot;</i>{' '}
          button.
        </Text>
      )}
    </Box>
  );
}

type VerifyCurrentDeviceTileProps = {
  secretStorageKeyId?: string;
  secretStorageKeyContent?: SecretStorageKeyContent;
  hasVerifiedOtherDevice?: boolean;
  /** Told when this tile's verification dialog opens or closes. */
  onVerifyingChange?: (verifying: boolean) => void;
};
export function VerifyCurrentDeviceTile({
  secretStorageKeyId,
  secretStorageKeyContent,
  hasVerifiedOtherDevice = false,
  onVerifyingChange,
}: VerifyCurrentDeviceTileProps) {
  const [learnMore, setLearnMore] = useState(false);

  const [manualVerification, setManualVerification] = useState(false);
  const handleCancelVerification = () => setManualVerification(false);

  const {
    requestState,
    request: requestVerification,
    reset: handleExitVerification,
  } = useRequestOwnVerification();
  const requesting = requestState.status === AsyncStatus.Loading;
  const canVerifyManually = Boolean(secretStorageKeyId && secretStorageKeyContent);
  const canVerifyWithDevice = hasVerifiedOtherDevice;

  const verifying = requestState.status === AsyncStatus.Success;
  useEffect(() => {
    onVerifyingChange?.(verifying);
  }, [verifying, onVerifyingChange]);

  return (
    <>
      <InfoCard
        variant="Critical"
        title="Unverified"
        description={
          <>
            {describeOptions(canVerifyWithDevice, canVerifyManually)}{' '}
            <Text as="a" size="T200" onClick={() => setLearnMore(!learnMore)}>
              <b>{learnMore ? 'View Less' : 'Learn More'}</b>
            </Text>
          </>
        }
        after={
          !(manualVerification && canVerifyManually) && (
            <Box gap="200" alignItems="Center">
              {canVerifyWithDevice && (
                <Button
                  size="300"
                  variant="Critical"
                  radii="300"
                  onClick={requestVerification}
                  before={requesting && <Spinner size="100" variant="Critical" fill="Solid" />}
                  disabled={requesting}
                >
                  <Text as="span" size="B300">
                    Verify with Device
                  </Text>
                </Button>
              )}
              {canVerifyManually && (
                <Button
                  size="300"
                  variant="Critical"
                  fill="Soft"
                  radii="300"
                  outlined
                  onClick={() => setManualVerification(true)}
                >
                  <Text as="span" size="B300">
                    Verify Manually
                  </Text>
                </Button>
              )}
            </Box>
          )
        }
      >
        {learnMore && (
          <LearnStartVerificationFromOtherDevice canVerifyManually={canVerifyManually} />
        )}
        {requestState.status === AsyncStatus.Error && (
          <Text size="T200">{errorMessage(requestState.error)}</Text>
        )}
        {requestState.status === AsyncStatus.Success && (
          <DeviceVerification request={requestState.data} onExit={handleExitVerification} />
        )}
      </InfoCard>
      {manualVerification && secretStorageKeyId && secretStorageKeyContent && (
        <ManualVerificationTile
          secretStorageKeyId={secretStorageKeyId}
          secretStorageKeyContent={secretStorageKeyContent}
          options={
            <Chip
              aria-label="Dismiss"
              type="button"
              variant="Secondary"
              fill="Soft"
              radii="Pill"
              onClick={handleCancelVerification}
            >
              <Icon size="100" src={Icons.Cross} />
            </Chip>
          }
        />
      )}
    </>
  );
}

type VerifyOtherDeviceTileProps = {
  crypto: CryptoApi;
  deviceId: string;
};
export function VerifyOtherDeviceTile({ crypto, deviceId }: VerifyOtherDeviceTileProps) {
  const mx = useMatrixClient();
  const [requestState, setRequestState] = useState<AsyncState<VerificationRequest, Error>>({
    status: AsyncStatus.Idle,
  });

  const requestVerification = useAsync<VerificationRequest, Error, []>(
    useCallback(async () => {
      const clockWarning = await verificationClockWarning(mx);
      if (clockWarning) throw new Error(clockWarning);
      return crypto.requestDeviceVerification(mx.getSafeUserId(), deviceId);
    }, [mx, crypto, deviceId]),
    setRequestState,
  );

  const handleExit = useCallback(() => {
    setRequestState({
      status: AsyncStatus.Idle,
    });
  }, []);

  const requesting = requestState.status === AsyncStatus.Loading;
  return (
    <InfoCard
      variant="Warning"
      title="Unverified"
      description="Verify device identity and grant access to encrypted messages."
      after={
        <Button
          size="300"
          variant="Warning"
          radii="300"
          onClick={requestVerification}
          before={requesting && <Spinner size="100" variant="Warning" fill="Solid" />}
          disabled={requesting}
        >
          <Text as="span" size="B300">
            Verify
          </Text>
        </Button>
      }
    >
      {requestState.status === AsyncStatus.Error && (
        <Text size="T200">{errorMessage(requestState.error)}</Text>
      )}
      {requestState.status === AsyncStatus.Success && (
        <DeviceVerification request={requestState.data} onExit={handleExit} />
      )}
    </InfoCard>
  );
}

type EnableVerificationProps = {
  visible: boolean;
  loading?: boolean;
  /** `TurnOn` when an identity exists but recovery is off: keep the identity. */
  mode?: SetupMode.Create | SetupMode.TurnOn;
};
export function EnableVerification({
  visible,
  loading,
  mode = SetupMode.Create,
}: EnableVerificationProps) {
  const [open, setOpen] = useState(false);

  const handleCancel = useCallback(() => setOpen(false), []);

  return (
    <>
      {visible && (
        <Button
          size="300"
          radii="300"
          onClick={() => setOpen(true)}
          disabled={loading}
          before={loading && <Spinner size="100" variant="Primary" fill="Solid" />}
        >
          <Text as="span" size="B300">
            {mode === SetupMode.TurnOn ? 'Turn on recovery' : 'Enable'}
          </Text>
        </Button>
      )}
      {open && (
        <Overlay open backdrop={<OverlayBackdrop />}>
          <OverlayCenter>
            <FocusTrap
              focusTrapOptions={{
                initialFocus: false,
                clickOutsideDeactivates: false,
                escapeDeactivates: false,
              }}
            >
              <DeviceVerificationSetup onCancel={handleCancel} mode={mode} />
            </FocusTrap>
          </OverlayCenter>
        </Overlay>
      )}
    </>
  );
}

type DeviceVerificationOptionsProps = {
  /** Offer "Turn off recovery"; only when it is on. */
  recoveryOn: boolean;
};
export function DeviceVerificationOptions({ recoveryOn }: DeviceVerificationOptionsProps) {
  const [menuCords, setMenuCords] = useState<RectCords>();
  const authMetadata = useAuthMetadata();
  const accountManagementActions = useAccountManagementActions();

  const [reset, setReset] = useState(false);
  const [turnOff, setTurnOff] = useState(false);
  const handleCancelTurnOff = useCallback(() => setTurnOff(false), []);

  const handleCancelReset = useCallback(() => {
    setReset(false);
  }, []);

  const handleMenu: MouseEventHandler<HTMLButtonElement> = (event) => {
    setMenuCords(event.currentTarget.getBoundingClientRect());
  };

  const handleReset = () => {
    setMenuCords(undefined);

    if (authMetadata) {
      const authUrl = authMetadata.account_management_uri ?? authMetadata.issuer;
      openWebUrl(
        withSearchParam(authUrl, {
          action: accountManagementActions.crossSigningReset,
        }),
      );
      return;
    }

    setReset(true);
  };

  return (
    <>
      <IconButton
        aria-haspopup="menu"
        aria-expanded={!!menuCords}
        aria-pressed={!!menuCords}
        variant="SurfaceVariant"
        size="300"
        radii="300"
        onClick={handleMenu}
        aria-label="More Options"
      >
        <Icon size="100" src={Icons.VerticalDots} />
      </IconButton>
      <PopOut
        anchor={menuCords}
        offset={5}
        position="Bottom"
        align="Center"
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: false,
              onDeactivate: () => setMenuCords(undefined),
              clickOutsideDeactivates: true,
              isKeyForward: (evt: KeyboardEvent) =>
                evt.key === 'ArrowDown' || evt.key === 'ArrowRight',
              isKeyBackward: (evt: KeyboardEvent) =>
                evt.key === 'ArrowUp' || evt.key === 'ArrowLeft',
              escapeDeactivates: stopPropagation,
            }}
          >
            <Menu>
              <Box direction="Column" gap="100" style={{ padding: config.space.S100 }}>
                {recoveryOn && (
                  <MenuItem
                    variant="Critical"
                    onClick={() => {
                      setMenuCords(undefined);
                      setTurnOff(true);
                    }}
                    size="300"
                    radii="300"
                    fill="None"
                  >
                    <Text as="span" size="T300" truncate>
                      Turn off recovery…
                    </Text>
                  </MenuItem>
                )}
                <MenuItem
                  variant="Critical"
                  onClick={handleReset}
                  size="300"
                  radii="300"
                  fill="None"
                >
                  <Text as="span" size="T300" truncate>
                    Reset
                  </Text>
                </MenuItem>
              </Box>
            </Menu>
          </FocusTrap>
        }
      />
      {reset && <DeviceVerificationResetOverlay onCancel={handleCancelReset} />}
      {turnOff && <TurnOffRecoveryOverlay onCancel={handleCancelTurnOff} />}
    </>
  );
}
