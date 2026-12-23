import { FormEventHandler, ReactNode, useEffect, useRef, useState } from 'react';
import { FocusTrap } from '../focus-trap';
import {
  Box,
  Button,
  color,
  config,
  Header,
  Icon,
  IconButton,
  Icons,
  Input,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Spinner,
  Text,
} from 'folds';
import { Dialog, DialogTitle } from '../dialog';
import type { MatrixClient } from 'matrix-js-sdk';
import { stopPropagation } from '../../utils/keyboard';
import { isTauri } from '../../utils/desktop-notifications';
import {
  describeQrFailure,
  prepareSignIn,
  QrIntent,
  QrLoginController,
  QrLoginDeps,
  QrLoginState,
  QrPhase,
  QrSignInResult,
  randomDeviceId,
} from '../../utils/qrLogin';
import { QrCode } from './QrCode';

const QR_SIZE = 240;

/**
 * Open the approval page in a browser. In the shell `window.open` is handed to the system browser
 * and returns null, so there a call is as good as an open; in a browser null means it was blocked
 * (the click that started the flow is too long ago), and the user opens it with a button instead.
 */
const openApprovalPage = (uri: string): boolean => {
  const opened = window.open(uri, '_blank');
  if (isTauri()) return true;
  if (!opened) return false;
  opened.opener = null;
  return true;
};

const productionDeps: QrLoginDeps = {
  loadRendezvous: () => import('matrix-js-sdk/lib/rendezvous'),
  openApprovalPage,
  prepareSignIn,
  newDeviceId: randomDeviceId,
  sleep: (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
};

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <Box as="ol" direction="Column" gap="100" style={{ margin: 0, paddingLeft: config.space.S500 }}>
      {items.map((item, i) => (
        <Text as="li" key={i} size="T300" priority="400">
          {item}
        </Text>
      ))}
    </Box>
  );
}

function Busy({ label }: { label?: string }) {
  return (
    <Box direction="Column" alignItems="Center" gap="300" style={{ padding: config.space.S500 }}>
      <Spinner size="600" variant="Secondary" />
      {label && (
        <Text size="T300" priority="400" align="Center">
          {label}
        </Text>
      )}
    </Box>
  );
}

type FlowProps = {
  intent: QrIntent;
  client: MatrixClient;
  onSignedIn?: (result: QrSignInResult) => Promise<void>;
  onRetry: () => void;
  onClose: () => void;
};

function QrLoginFlow({ intent, client, onSignedIn, onRetry, onClose }: FlowProps) {
  const [state, setState] = useState<QrLoginState>({ phase: QrPhase.Loading });
  const [typed, setTyped] = useState('');

  // Made in the effect, not during render: a controller that unmounts is cancelled for good.
  const [controller, setController] = useState<QrLoginController>();

  // Read through a ref: a parent re-rendering with a new callback must not restart the flow.
  const onSignedInRef = useRef(onSignedIn);
  onSignedInRef.current = onSignedIn;

  useEffect(() => {
    const c = new QrLoginController(intent, client, productionDeps, setState, (result) =>
      onSignedInRef.current ? onSignedInRef.current(result) : Promise.resolve(),
    );
    setController(c);
    c.start().catch((err) => console.error('[qr-login] could not start', err));
    return () => {
      c.cancel().catch(() => undefined);
    };
  }, [intent, client]);

  const handleCheckCode: FormEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();
    controller?.submitCheckCode(typed).catch(() => undefined);
  };

  const close = () => {
    if (!controller) {
      onClose();
      return;
    }
    controller.cancel().finally(onClose);
  };

  switch (state.phase) {
    case QrPhase.ShowingCode:
      return (
        <Box direction="Column" gap="400" alignItems="Center">
          <Text size="H5" align="Center">
            {intent === QrIntent.Link
              ? 'Scan this code with the new device'
              : 'Scan this code with a device you are signed in on'}
          </Text>
          {state.code ? (
            <QrCode data={state.code} size={QR_SIZE} label="Sign in QR code" />
          ) : (
            <Busy />
          )}
          <Steps
            items={
              intent === QrIntent.Link
                ? [
                    'On the new device, open Prinny or another Matrix app.',
                    'Choose Sign in with QR code.',
                    'Point its camera at this code.',
                    'Follow the steps on both devices.',
                  ]
                : [
                    'On a phone or computer you are signed in on, open your Matrix app.',
                    'Open Link new device (in Element X: your avatar, then Link new device).',
                    'Point its camera at this code.',
                    'Follow the steps on both devices.',
                  ]
            }
          />
          <Button variant="Secondary" fill="Soft" onClick={close} style={{ alignSelf: 'stretch' }}>
            <Text size="B400">Cancel</Text>
          </Button>
        </Box>
      );

    case QrPhase.CheckCode:
      return (
        <Box as="form" onSubmit={handleCheckCode} direction="Column" gap="400">
          <Text size="H5">Enter the code shown on the other device</Text>
          <Text size="T300" priority="400">
            The other device now shows a 2-digit code. Typing it here confirms that the device you
            are connected to is yours.
          </Text>
          <Box direction="Column" gap="100">
            <Input
              aria-label="Check code"
              name="checkCode"
              variant="Background"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={4}
              autoFocus
              value={typed}
              onChange={(evt) => setTyped(evt.currentTarget.value)}
              style={{ fontSize: '1.5em', letterSpacing: '0.4em', textAlign: 'center' }}
            />
            {state.checkCodeMismatch && (
              <Text role="alert" size="T300" style={{ color: color.Critical.Main }}>
                That code does not match. Check the other device and try again.
              </Text>
            )}
          </Box>
          <Box direction="Column" gap="200">
            <Button type="submit" variant="Primary" disabled={typed.trim() === ''}>
              <Text size="B400">Continue</Text>
            </Button>
            <Button
              type="button"
              variant="Secondary"
              fill="Soft"
              onClick={() => (controller ? controller.decline().finally(onClose) : onClose())}
            >
              <Text size="B400">Cancel</Text>
            </Button>
          </Box>
        </Box>
      );

    case QrPhase.OpenApproval:
      return (
        <Box direction="Column" gap="400">
          <Text size="H5">Approve the sign in</Text>
          <Text size="T300" priority="400">
            Open your homeserver&apos;s sign in page and approve the new device there.
          </Text>
          <Button
            as="a"
            href={state.approvalUri}
            target="_blank"
            rel="noreferrer noopener"
            variant="Primary"
            onClick={() => controller?.approvalOpened()}
            after={<Icon size="100" src={Icons.External} />}
          >
            <Text size="B400">Open the sign in page</Text>
          </Button>
          <Button variant="Secondary" fill="Soft" onClick={close}>
            <Text size="B400">Cancel</Text>
          </Button>
        </Box>
      );

    case QrPhase.Waiting:
      return (
        <Box direction="Column" gap="400">
          {intent === QrIntent.SignIn ? (
            <>
              <Text size="H5">Check the other device</Text>
              <Text size="T300" priority="400">
                Approve this sign in on your other device. If its sign in page asks for a code,
                enter this one:
              </Text>
              <Text size="H2" align="Center" style={{ letterSpacing: '0.2em' }}>
                {state.userCode}
              </Text>
              <Busy label="Waiting for the other device..." />
            </>
          ) : (
            <>
              <Text size="H5">Approve in your browser</Text>
              <Text size="T300" priority="400">
                Your homeserver&apos;s sign in page has opened in the browser. If it asks for a
                code, enter the one the new device shows. Then approve the new device; this device
                sends it your encryption keys.
              </Text>
              <Busy label="Waiting for the new device..." />
            </>
          )}
          <Button variant="Secondary" fill="Soft" onClick={close}>
            <Text size="B400">Cancel</Text>
          </Button>
        </Box>
      );

    case QrPhase.Done:
      return (
        <Box direction="Column" gap="400">
          <Box alignItems="Center" gap="200">
            <Icon src={Icons.Check} style={{ color: color.Success.Main }} />
            <Text size="H5">{intent === QrIntent.Link ? 'New device signed in' : 'Signed in'}</Text>
          </Box>
          <Text size="T300" priority="400">
            {intent === QrIntent.Link
              ? 'The new device is verified and can read your encrypted messages.'
              : 'Opening your account...'}
          </Text>
          {intent === QrIntent.Link && (
            <Button variant="Primary" onClick={onClose}>
              <Text size="B400">Done</Text>
            </Button>
          )}
        </Box>
      );

    case QrPhase.Error: {
      const { title, message } = describeQrFailure(state.failure, intent);
      return (
        <Box direction="Column" gap="400">
          <Box alignItems="Center" gap="200">
            <Icon src={Icons.Warning} style={{ color: color.Critical.Main }} />
            <Text size="H5">{title}</Text>
          </Box>
          <Text size="T300" priority="400">
            {message}
          </Text>
          <Box direction="Column" gap="200">
            <Button variant="Primary" onClick={onRetry}>
              <Text size="B400">Start again</Text>
            </Button>
            <Button variant="Secondary" fill="Soft" onClick={onClose}>
              <Text size="B400">Close</Text>
            </Button>
          </Box>
        </Box>
      );
    }

    case QrPhase.Loading:
    default:
      return <Busy />;
  }
}

type QrLoginPromptProps = {
  intent: QrIntent;
  /** Link: the signed-in client. Sign in: a client on the server whose rendezvous to use. */
  client: MatrixClient;
  /** Sign in only: store the new session; the prompt shows "Signed in" until it resolves. */
  onSignedIn?: (result: QrSignInResult) => Promise<void>;
  onClose: () => void;
};

/** Sign in with a QR code, or let a new device sign in with one. */
export function QrLoginPrompt({ intent, client, onSignedIn, onClose }: QrLoginPromptProps) {
  // A new attempt is a new controller, so "Start again" remounts the flow.
  const [attempt, setAttempt] = useState(0);
  const title = intent === QrIntent.Link ? 'Link New Device' : 'Sign in with QR Code';

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: false,
            onDeactivate: onClose,
            clickOutsideDeactivates: false,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Dialog variant="Surface" style={{ maxWidth: 420 }}>
            <Header
              style={{
                padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
                borderBottomWidth: config.borderWidth.B300,
              }}
              variant="Surface"
              size="500"
            >
              <Box grow="Yes">
                <DialogTitle size="H4">{title}</DialogTitle>
              </Box>
              <IconButton size="300" onClick={onClose} radii="300" aria-label="Close">
                <Icon src={Icons.Cross} />
              </IconButton>
            </Header>
            <Box direction="Column" style={{ padding: config.space.S400 }}>
              <QrLoginFlow
                key={attempt}
                intent={intent}
                client={client}
                onSignedIn={onSignedIn}
                onRetry={() => setAttempt((n) => n + 1)}
                onClose={onClose}
              />
            </Box>
          </Dialog>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}
