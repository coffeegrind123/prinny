import {
  FormEventHandler,
  KeyboardEvent,
  forwardRef,
  useCallback,
  useEffect,
  useState,
} from 'react';
import {
  Header,
  Box,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Text,
  IconButton,
  Icon,
  Icons,
  config,
  Button,
  Chip,
  color,
  Spinner,
} from 'folds';
import { Checkbox } from './labelled-control';
import { Dialog, DialogTitle } from './dialog';
import FileSaver from '../utils/save-file';
import { FocusTrap } from './focus-trap';
import to from '../utils/await-to';
import { AuthDict, IAuthData, MatrixError, UIAuthCallback } from 'matrix-js-sdk';
import { PasswordInput } from './password-input';
import { ContainerColor } from '../styles/ContainerColor.css';
import { copyToClipboard } from '../utils/dom';
import { recoveryKeyFilename } from '../utils/recoveryKeyFile';
import {
  deleteAllKeyBackups,
  keyBackupWanted,
  recordKeyBackupChoice,
} from '../utils/keyBackupPreference';
import { AsyncStatus, useAsyncCallback } from '../hooks/useAsyncCallback';
import { clearSecretStorageKeys } from '../../client/secretStorageKeys';
import { resetIdentityKeepingRecovery } from '../utils/resetIdentity';
import { ActionUIA, ActionUIAFlowsLoader } from './ActionUIA';
import { useMatrixClient } from '../hooks/useMatrixClient';
import { useAlive } from '../hooks/useAlive';
import { errorMessage } from '../utils/errorMessage';

type UIACallback<T> = (
  authDict: AuthDict | null,
) => Promise<[IAuthData, undefined] | [undefined, T]>;

type PerformAction<T> = (authDict: AuthDict | null) => Promise<T>;

type UIAAction<T> = {
  authData: IAuthData;
  callback: UIACallback<T>;
  cancelCallback: () => void;
};

function makeUIAAction<T>(
  authData: IAuthData,
  performAction: PerformAction<T>,
  resolve: (data: T) => void,
  reject: (error?: any) => void,
): UIAAction<T> {
  const action: UIAAction<T> = {
    authData,
    callback: async (authDict) => {
      const [error, data] = await to<T, MatrixError | Error>(performAction(authDict));

      if (error instanceof MatrixError && error.httpStatus === 401) {
        return [error.data as IAuthData, undefined];
      }

      if (error) {
        reject(error);
        throw error;
      }

      resolve(data);
      return [undefined, data];
    },
    cancelCallback: reject,
  };

  return action;
}

/**
 * - `Create`: the account has no identity; make one, with recovery.
 * - `Reset`: replace the identity. Every device becomes unverified.
 * - `TurnOn`: recovery was turned off; store the existing identity's keys in
 *   new recovery without creating new ones.
 */
export enum SetupMode {
  Create = 'create',
  Reset = 'reset',
  TurnOn = 'turnOn',
}

type SetupVerificationProps = {
  onComplete: (recoveryKey: string) => void;
  mode?: SetupMode;
  /** Called when setup starts and stops, so a container can hold its close button while it runs. */
  onBusyChange?: (busy: boolean) => void;
};
export function SetupVerification({
  onComplete,
  mode = SetupMode.Create,
  onBusyChange,
}: SetupVerificationProps) {
  const mx = useMatrixClient();
  const alive = useAlive();

  const [uiaAction, setUIAAction] = useState<UIAAction<void>>();
  // Starts from the account's recorded choice, so an opt-out made in Element is kept.
  const [backUp, setBackUp] = useState(() => keyBackupWanted(mx));
  const [nextAuthData, setNextAuthData] = useState<IAuthData | null>(); // null means no next action.

  const handleAction = useCallback(
    async (authDict: AuthDict) => {
      if (!uiaAction) {
        throw new Error('Unexpected Error! UIA action is perform without data.');
      }
      if (alive()) {
        setNextAuthData(null);
      }
      const [authData] = await uiaAction.callback(authDict);

      if (alive() && authData) {
        setNextAuthData(authData);
      }
    },
    [uiaAction, alive],
  );

  const resetUIA = useCallback(() => {
    if (!alive()) return;
    setUIAAction(undefined);
    setNextAuthData(undefined);
  }, [alive]);

  const authUploadDeviceSigningKeys: UIAuthCallback<void> = useCallback(
    (makeRequest) =>
      new Promise<void>((resolve, reject) => {
        makeRequest(null)
          .then(() => {
            resolve();
            resetUIA();
          })
          .catch((error) => {
            if (error instanceof MatrixError && error.httpStatus === 401) {
              const authData = error.data as IAuthData;
              const action = makeUIAAction(
                authData,
                makeRequest as PerformAction<void>,
                resolve,
                (err) => {
                  resetUIA();
                  reject(err);
                },
              );
              if (alive()) {
                setUIAAction(action);
              } else {
                reject(new Error('Authentication failed! Failed to setup device verification.'));
              }
              return;
            }
            reject(error);
          });
      }),
    [alive, resetUIA],
  );

  const [setupState, setup] = useAsyncCallback<void, Error, [string | undefined, boolean]>(
    useCallback(
      async (passphrase, withBackup) => {
        const crypto = mx.getCrypto();
        if (!crypto) throw new Error('Unexpected Error! Crypto module not found!');

        const hasIdentity = await crypto.userHasCrossSigningKeys(mx.getSafeUserId(), true);
        // "Enable" is offered whenever the master key account data isn't in the local store,
        // which is also true before it has synced. Setting up again would replace a working
        // identity and its secret storage, so only the explicit reset path may do that.
        if (mode === SetupMode.Create && hasIdentity) {
          throw new Error(
            'This account already has device verification set up. Verify with your recovery key or another device instead.',
          );
        }
        if (mode === SetupMode.TurnOn) {
          // Only identity keys this device holds can be stored. Creating new ones here would
          // unverify every device, so check before changing anything.
          const { privateKeysCachedLocally: held } = await crypto.getCrossSigningStatus();
          if (!hasIdentity || !(held.masterKey && held.selfSigningKey && held.userSigningKey)) {
            throw new Error(
              'This device does not hold your identity keys. Turn recovery on from a verified device that does.',
            );
          }
        }

        const recoveryKeyData = await crypto.createRecoveryKeyFromPassphrase(passphrase);
        if (!recoveryKeyData.encodedPrivateKey) {
          throw new Error('Unexpected Error! Failed to create recovery key.');
        }

        // Only Create and Reset make a new identity, and it comes before the new secret storage:
        // it asks for the account password, and a refused or cancelled prompt must leave the
        // existing recovery key working. TurnOn stores the identity keys this device holds.
        if (mode !== SetupMode.TurnOn) {
          await resetIdentityKeepingRecovery(mx, crypto, authUploadDeviceSigningKeys);
        }

        clearSecretStorageKeys();

        // Stores the identity keys this device holds (the new ones, after a reset) in the new
        // secret storage.
        await crypto.bootstrapSecretStorage({
          createSecretStorageKey: async () => recoveryKeyData,
          setupNewSecretStorage: true,
        });

        if (withBackup) {
          // Turning on again keeps a backup this device already uploads to; its key was just
          // stored with the rest. A new backup would leave the old keys behind.
          const keepBackup =
            mode === SetupMode.TurnOn && (await crypto.getActiveSessionBackupVersion()) !== null;
          if (!keepBackup) await crypto.resetKeyBackup();
        } else {
          // A backup left from before cannot be opened with the new key, so remove it rather
          // than leave one that shows as locked forever.
          await deleteAllKeyBackups(crypto);
        }
        await recordKeyBackupChoice(mx, withBackup);

        onComplete(recoveryKeyData.encodedPrivateKey);
      },
      [mx, onComplete, authUploadDeviceSigningKeys, mode],
    ),
  );

  const loading = setupState.status === AsyncStatus.Loading;
  useEffect(() => {
    onBusyChange?.(loading);
  }, [loading, onBusyChange]);

  const handleSubmit: FormEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();
    if (loading) return;

    const target = evt.target as HTMLFormElement | undefined;
    const passphraseInput = target?.passphraseInput as HTMLInputElement | undefined;
    let passphrase: string | undefined;
    if (passphraseInput && passphraseInput.value.length > 0) {
      passphrase = passphraseInput.value;
    }

    // The failure is shown below, so the rethrown rejection would only add console noise.
    setup(passphrase, backUp).catch(() => undefined);
  };

  return (
    <Box as="form" onSubmit={handleSubmit} direction="Column" gap="400">
      <Text size="T300">
        {mode === SetupMode.TurnOn ? (
          <>
            Recovery is off. Turning it on makes a new <b>recovery key</b> and stores a copy of your
            existing identity keys on your homeserver. Your identity and verified devices stay as
            they are.
          </>
        ) : (
          <>
            A <b>recovery key</b> lets you verify this account when no other device is signed in. It
            is the only way back into your encrypted messages if you lose every device.
          </>
        )}
      </Text>
      <Text size="T200" priority="300">
        Your recovery key never leaves your devices. It locks a copy of your cross-signing keys that
        is stored on your homeserver, so the server holds them but cannot read them.
      </Text>
      <Box direction="Column" gap="100">
        <Text size="L400">Passphrase (optional)</Text>
        <PasswordInput
          aria-label="Passphrase (optional)"
          name="passphraseInput"
          size="400"
          readOnly={loading}
        />
        <Text size="T200" priority="300">
          A passphrase is a memorable way to produce the same key. It is not your login password.
          Use a long one: a weak passphrase can be guessed by anyone who can read your account data.
        </Text>
      </Box>
      <Box
        alignItems="Start"
        gap="200"
        role="checkbox"
        aria-checked={backUp}
        tabIndex={0}
        style={{ cursor: 'pointer' }}
        onClick={() => !loading && setBackUp((v) => !v)}
        onKeyDown={(evt: KeyboardEvent) => {
          if (evt.key === ' ') {
            evt.preventDefault();
            if (!loading) setBackUp((v) => !v);
          }
        }}
      >
        <Checkbox size="300" variant="Primary" checked={backUp} readOnly tabIndex={-1} />
        <Box direction="Column" gap="100">
          <Text size="T300">Back up my message keys to my homeserver</Text>
          <Text size="T200" priority="300">
            Lets you read older messages after signing in on a new device. The backup is encrypted,
            so your homeserver cannot read it. Without it, signing out or losing your devices can
            lose messages unless you export a key file.
          </Text>
        </Box>
      </Box>
      <Button
        type="submit"
        disabled={loading}
        before={loading && <Spinner size="200" variant="Primary" fill="Solid" />}
      >
        <Text size="B400">
          {mode === SetupMode.TurnOn ? 'Turn on recovery' : 'Create recovery key'}
        </Text>
      </Button>
      {setupState.status === AsyncStatus.Error && (
        <Text size="T200" style={{ color: color.Critical.Main }}>
          <b>{errorMessage(setupState.error, 'Unexpected Error!')}</b>
        </Text>
      )}
      {nextAuthData !== null && uiaAction && (
        <ActionUIAFlowsLoader
          authData={nextAuthData ?? uiaAction.authData}
          unsupported={() => (
            <Text size="T200">
              Authentication steps to perform this action are not supported by client.
            </Text>
          )}
        >
          {(ongoingFlow) => (
            <ActionUIA
              authData={nextAuthData ?? uiaAction.authData}
              ongoingFlow={ongoingFlow}
              action={handleAction}
              onCancel={uiaAction.cancelCallback}
            />
          )}
        </ActionUIAFlowsLoader>
      )}
    </Box>
  );
}

type RecoveryKeyDisplayProps = {
  recoveryKey: string;
  onDone: () => void;
};
export function RecoveryKeyDisplay({ recoveryKey, onDone }: RecoveryKeyDisplayProps) {
  const mx = useMatrixClient();
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleCopy = () => {
    copyToClipboard(recoveryKey);
    setCopied(true);
  };

  const handleDownload = () => {
    const blob = new Blob([recoveryKey], {
      type: 'text/plain;charset=us-ascii',
    });
    FileSaver.saveAs(blob, recoveryKeyFilename(mx.getSafeUserId()));
  };

  const safeToDisplayKey = show ? recoveryKey : recoveryKey.replace(/[^\s]/g, '*');

  return (
    <Box direction="Column" gap="400">
      <Text size="T300">
        Save this key before you continue. It is shown once, and neither Prinny nor your homeserver
        can recover it. If you lose it and every signed-in device, your encrypted messages stay
        locked.
      </Text>
      <Box direction="Column" gap="100">
        <Text size="L400">Recovery key</Text>
        <Box
          className={ContainerColor({ variant: 'SurfaceVariant' })}
          style={{
            padding: config.space.S300,
            borderRadius: config.radii.R400,
          }}
          alignItems="Center"
          justifyContent="Center"
          gap="400"
        >
          <Text style={{ fontFamily: 'monospace' }} size="T200" priority="300">
            {safeToDisplayKey}
          </Text>
          <Chip onClick={() => setShow(!show)} variant="Secondary" radii="Pill">
            <Text size="B300">{show ? 'Hide' : 'Show'}</Text>
          </Chip>
        </Box>
      </Box>
      <Box direction="Column" gap="200">
        <Button onClick={handleCopy}>
          <Text size="B400">{copied ? 'Copied' : 'Copy key'}</Text>
        </Button>
        <Button onClick={handleDownload} fill="Soft">
          <Text size="B400">Download as file</Text>
        </Button>
      </Box>
      <Box
        alignItems="Center"
        gap="200"
        role="checkbox"
        aria-checked={saved}
        tabIndex={0}
        style={{ cursor: 'pointer' }}
        onClick={() => setSaved((v) => !v)}
        onKeyDown={(evt: KeyboardEvent) => {
          if (evt.key === ' ') {
            evt.preventDefault();
            setSaved((v) => !v);
          }
        }}
      >
        <Checkbox size="300" variant="Primary" checked={saved} readOnly tabIndex={-1} />
        <Text size="T300">I have saved my recovery key somewhere safe.</Text>
      </Box>
      <Button variant="Primary" disabled={!saved} onClick={onDone}>
        <Text size="B400">Done</Text>
      </Button>
    </Box>
  );
}

type DeviceVerificationSetupProps = {
  onCancel: () => void;
  /** `Create` or `TurnOn`; resetting has its own dialog. */
  mode?: SetupMode.Create | SetupMode.TurnOn;
};
export const DeviceVerificationSetup = forwardRef<HTMLDivElement, DeviceVerificationSetupProps>(
  ({ onCancel, mode = SetupMode.Create }, ref) => {
    const [recoveryKey, setRecoveryKey] = useState<string>();

    return (
      <Dialog ref={ref}>
        <Header
          style={{
            padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
            borderBottomWidth: config.borderWidth.B300,
          }}
          variant="Surface"
          size="500"
        >
          <Box grow="Yes">
            <DialogTitle size="H4">
              {mode === SetupMode.TurnOn ? 'Turn on recovery' : 'Set up recovery'}
            </DialogTitle>
          </Box>
          {/* Once a key exists it must be saved first, so only Done closes the dialog. */}
          {!recoveryKey && (
            <IconButton size="300" radii="300" onClick={onCancel} aria-label="Close">
              <Icon src={Icons.Cross} />
            </IconButton>
          )}
        </Header>
        <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
          {recoveryKey ? (
            <RecoveryKeyDisplay recoveryKey={recoveryKey} onDone={onCancel} />
          ) : (
            <SetupVerification onComplete={setRecoveryKey} mode={mode} />
          )}
        </Box>
      </Dialog>
    );
  },
);
type DeviceVerificationResetProps = {
  onCancel: () => void;
};
export const DeviceVerificationReset = forwardRef<HTMLDivElement, DeviceVerificationResetProps>(
  ({ onCancel }, ref) => {
    const [reset, setReset] = useState(false);
    const [busy, setBusy] = useState(false);
    const [recoveryKey, setRecoveryKey] = useState<string>();

    return (
      <Dialog ref={ref}>
        <Header
          style={{
            padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
            borderBottomWidth: config.borderWidth.B300,
          }}
          variant="Surface"
          size="500"
        >
          <Box grow="Yes">
            <DialogTitle size="H4">Reset encryption identity</DialogTitle>
          </Box>
          {/* Closable until the new key exists (it must be seen), except while setup runs. A
              cancelled password used to leave the dialog with no way out. */}
          {!busy && !recoveryKey && (
            <IconButton size="300" radii="300" onClick={onCancel} aria-label="Close">
              <Icon src={Icons.Cross} />
            </IconButton>
          )}
        </Header>
        {reset ? (
          <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
            {recoveryKey ? (
              <RecoveryKeyDisplay recoveryKey={recoveryKey} onDone={onCancel} />
            ) : (
              <SetupVerification
                onComplete={setRecoveryKey}
                mode={SetupMode.Reset}
                onBusyChange={setBusy}
              />
            )}
          </Box>
        ) : (
          <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
            <Box direction="Column" gap="300">
              <Text size="T300">
                This creates a new encryption identity and a new recovery key. It cannot be undone.
                Only do it if you have lost your recovery key and have no signed-in device to verify
                from.
              </Text>
              <Text as="div" size="T300">
                <ul style={{ margin: 0, paddingLeft: '1.25rem', display: 'grid', gap: '0.5rem' }}>
                  <li>
                    Your current key backup is deleted, so messages that only exist there stay
                    locked.
                  </li>
                  <li>
                    Everyone who verified you sees a security warning, which is how they can tell
                    your identity changed.
                  </li>
                </ul>
              </Text>
            </Box>
            <Button variant="Critical" onClick={() => setReset(true)}>
              <Text size="B400">Reset encryption identity</Text>
            </Button>
          </Box>
        )}
      </Dialog>
    );
  },
);

/** The reset dialog on its own layer; only its buttons close it, never a stray click or Escape. */
export function DeviceVerificationResetOverlay({ onCancel }: DeviceVerificationResetProps) {
  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            clickOutsideDeactivates: false,
            escapeDeactivates: false,
          }}
        >
          <DeviceVerificationReset onCancel={onCancel} />
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
