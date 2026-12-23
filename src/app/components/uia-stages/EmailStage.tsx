import { useEffect, useCallback, useMemo, useState, FormEventHandler } from 'react';
import { Text, Box, Button, config, Input, color, Spinner } from 'folds';
import { Dialog, DialogTitle } from '../dialog';
import { AuthDict, AuthType, MatrixError } from 'matrix-js-sdk';
import { StageComponentProps } from './types';
import { AsyncState, AsyncStatus } from '../../hooks/useAsyncCallback';
import { RequestEmailTokenCallback, RequestEmailTokenResponse } from '../../hooks/types';
import { errorMessage } from '../../utils/errorMessage';
import { ErrorCode } from '../../cs-errorcode';
import {
  describeEmailTokenError,
  startEmailPoll,
  suggestEmailFix,
} from '../../pages/auth/register/registerHelpers';

const POLL_INTERVAL_MS = 4000;

// What a homeserver answers when the email stage is submitted before the link was opened.
const NOT_VALIDATED_CODES: string[] = [ErrorCode.M_UNAUTHORIZED, ErrorCode.M_THREEPID_AUTH_FAILED];

function EmailSuggestion({
  suggestion,
  onPick,
}: {
  suggestion: string;
  onPick: (email: string) => void;
}) {
  return (
    <Text size="T300">
      Did you mean{' '}
      <Button
        type="button"
        size="300"
        variant="Primary"
        fill="None"
        onClick={() => onPick(suggestion)}
      >
        <Text as="span" size="B300">
          {suggestion}
        </Text>
      </Button>
      ?
    </Text>
  );
}

function EmailErrorDialog({
  title,
  message,
  defaultEmail,
  onRetry,
  onCancel,
}: {
  title: string;
  message: string;
  defaultEmail?: string;
  onRetry: (email: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(defaultEmail ?? '');
  const suggestion = suggestEmailFix(value.trim());

  const handleFormSubmit: FormEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();
    const email = value.trim();
    if (email) {
      onRetry(email);
    }
  };

  return (
    <Dialog>
      <Box
        as="form"
        onSubmit={handleFormSubmit}
        style={{ padding: config.space.S400 }}
        direction="Column"
        gap="400"
      >
        <Box direction="Column" gap="100">
          <DialogTitle size="H4">{title}</DialogTitle>
          <Text>{message}</Text>
          <Text as="label" size="L400" style={{ paddingTop: config.space.S400 }}>
            Email
          </Text>
          <Input
            aria-label="Email"
            name="retryEmailInput"
            variant="Background"
            size="500"
            type="email"
            autoComplete="email"
            outlined
            value={value}
            onChange={(e) => setValue(e.currentTarget.value)}
            required
            autoFocus
          />
          {suggestion && <EmailSuggestion suggestion={suggestion} onPick={setValue} />}
        </Box>
        <Button variant="Primary" type="submit">
          <Text as="span" size="B400">
            Send Verification Email
          </Text>
        </Button>
        <Button variant="Secondary" fill="None" outlined type="button" onClick={onCancel}>
          <Text as="span" size="B400">
            Back to the Form
          </Text>
        </Button>
      </Box>
    </Dialog>
  );
}

export function EmailStageDialog({
  email,
  clientSecret,
  stageData,
  emailTokenState,
  requestEmailToken,
  submitAuthDict,
  pollAuthDict,
  onCancel,
}: StageComponentProps & {
  email?: string;
  clientSecret: string;
  emailTokenState: AsyncState<RequestEmailTokenResponse, MatrixError>;
  requestEmailToken: RequestEmailTokenCallback;
  /**
   * Submits the stage with no UI side effects. The parent moves on only once the
   * server shows the link was opened.
   */
  pollAuthDict?: (authDict: AuthDict) => Promise<void>;
}) {
  const { errorCode, error, session } = stageData;
  // The address of the latest request, so an error names what was actually tried.
  const [triedEmail, setTriedEmail] = useState(email);

  const sid = emailTokenState.status === AsyncStatus.Success ? emailTokenState.data.result.sid : '';
  const authDict: AuthDict | undefined = useMemo(() => {
    if (!sid) {
      return undefined;
    }
    const threepIDCreds = { sid, client_secret: clientSecret };
    return {
      type: AuthType.Email,
      threepid_creds: threepIDCreds,
      threepidCreds: threepIDCreds,
      session,
    };
  }, [sid, clientSecret, session]);

  const handleEmailSubmit = useCallback(
    (userEmail: string) => {
      setTriedEmail(userEmail);
      requestEmailToken(userEmail, clientSecret).catch(() => undefined);
    },
    [clientSecret, requestEmailToken],
  );

  useEffect(() => {
    if (email && !errorCode && emailTokenState.status === AsyncStatus.Idle) {
      handleEmailSubmit(email);
    }
  }, [email, errorCode, emailTokenState, handleEmailSubmit]);

  // Poll while the person is in their inbox, and check at once when they come back.
  useEffect(() => {
    if (!authDict || !pollAuthDict) {
      return undefined;
    }
    return startEmailPoll(() => pollAuthDict(authDict), POLL_INTERVAL_MS);
  }, [authDict, pollAuthDict]);

  if (emailTokenState.status === AsyncStatus.Loading) {
    return (
      <Box direction="Column" alignItems="Center" gap="400">
        <Spinner variant="Secondary" size="600" />
        <Text style={{ color: color.Secondary.Main }}>Sending verification email...</Text>
      </Box>
    );
  }

  if (emailTokenState.status === AsyncStatus.Error) {
    const { title, message } = describeEmailTokenError(emailTokenState.error, triedEmail);
    return (
      <EmailErrorDialog
        title={title}
        message={message}
        defaultEmail={triedEmail}
        onRetry={handleEmailSubmit}
        onCancel={onCancel}
      />
    );
  }

  if (emailTokenState.status === AsyncStatus.Success && authDict) {
    const sentTo = emailTokenState.data.email;
    let stageError: string | undefined;
    if (errorCode) {
      stageError = NOT_VALIDATED_CODES.includes(errorCode)
        ? 'The link has not been opened yet. Click it in the email, then try again.'
        : errorMessage({ errcode: errorCode, error });
    }
    return (
      <Dialog>
        <Box style={{ padding: config.space.S400 }} direction="Column" gap="400">
          <Box direction="Column" gap="200">
            <DialogTitle size="H4">Check Your Inbox</DialogTitle>
            <Text>
              We sent a link to <b>{sentTo}</b>. Open it to confirm your address.
              {pollAuthDict
                ? ' This window continues on its own once you have.'
                : ' Then come back here and continue.'}
            </Text>
            {pollAuthDict && (
              <Box alignItems="Center" gap="200">
                <Spinner variant="Secondary" size="200" />
                <Text size="T300" style={{ color: color.Secondary.Main }}>
                  Waiting for you to click the link...
                </Text>
              </Box>
            )}
            <Text size="T200" priority="300">
              Nothing arrived after a minute? Look in your spam folder, or send it again.
            </Text>
            {stageError && (
              <Text size="T300" style={{ color: color.Critical.Main }}>
                {stageError}
              </Text>
            )}
          </Box>
          <Button variant="Primary" onClick={() => submitAuthDict(authDict)}>
            <Text as="span" size="B400">
              I Clicked the Link
            </Text>
          </Button>
          <Box gap="200">
            <Button
              style={{ flexGrow: 1 }}
              variant="Secondary"
              fill="Soft"
              onClick={() => handleEmailSubmit(sentTo)}
            >
              <Text as="span" size="B400">
                Resend Email
              </Text>
            </Button>
            <Button
              style={{ flexGrow: 1 }}
              variant="Secondary"
              fill="None"
              outlined
              onClick={onCancel}
            >
              <Text as="span" size="B400">
                Change Email
              </Text>
            </Button>
          </Box>
        </Box>
      </Dialog>
    );
  }

  if (!email) {
    return (
      <EmailErrorDialog
        title="Provide Email"
        message="Enter the email address to send the verification link to."
        onRetry={handleEmailSubmit}
        onCancel={onCancel}
      />
    );
  }

  return null;
}
