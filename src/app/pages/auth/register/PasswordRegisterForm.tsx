import {
  Box,
  Button,
  Input,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Spinner,
  Text,
  color,
} from 'folds';
import { Checkbox } from '../../../components/labelled-control';
import { ChangeEventHandler, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AuthDict,
  AuthType,
  IAuthData,
  MatrixError,
  RegisterRequest,
  UIAFlow,
  createClient,
} from 'matrix-js-sdk';
import { PasswordInput } from '../../../components/password-input';
import {
  getLoginTermUrl,
  getUIAFlowForStages,
  hasStageInFlows,
  requiredStageInFlows,
} from '../../../utils/matrix-uia';
import { useUIACompleted, useUIAFlow, useUIAParams } from '../../../hooks/useUIAFlows';
import { AsyncState, AsyncStatus } from '../../../hooks/useAsyncCallback';
import { useAlive } from '../../../hooks/useAlive';
import { useDebounce } from '../../../hooks/useDebounce';
import { useAutoDiscoveryInfo } from '../../../hooks/useAutoDiscoveryInfo';
import { RegisterError, RegisterResult, register, useRegisterComplete } from './registerUtil';
import { FieldError, FieldHint } from '../FiledError';
import {
  AutoDummyStageDialog,
  AutoTermsStageDialog,
  EmailStageDialog,
  ReCaptchaStageDialog,
  RegistrationTokenStageDialog,
  FallbackStageDialog,
} from '../../../components/uia-stages';
import { useRegisterEmail } from '../../../hooks/useRegisterEmail';
import { ConfirmPasswordMatch } from '../../../components/ConfirmPasswordMatch';
import { UIAFlowOverlay } from '../../../components/UIAFlowOverlay';
import { RequestEmailTokenCallback, RequestEmailTokenResponse } from '../../../hooks/types';
import {
  TokenValidity,
  UsernameAvailability,
  checkRegistrationToken,
  checkUsernameAvailable,
  stillWaitingForEmail,
  suggestEmailFix,
} from './registerHelpers';

// Wait for a pause in typing before asking the server about a username or token.
const LIVE_CHECK_DEBOUNCE_MS = 400;

/**
 * Stages with a purpose-built dialog in this client. A flow made only of these
 * is preferred, because completing it never leaves the app.
 */
export const NATIVE_REGISTER_STAGES: string[] = [
  AuthType.RegistrationToken,
  AuthType.Terms,
  AuthType.Recaptcha,
  AuthType.Email,
  AuthType.Dummy,
];

/**
 * Kept as the name Register.tsx imports. Anything outside this list is not
 * unsupported any more — it is completed through the homeserver's own
 * fallback page (see FallbackStageDialog) — but a flow needing no fallback is
 * still the nicer one to pick when the server offers a choice.
 */
export const SUPPORTED_REGISTER_STAGES = NATIVE_REGISTER_STAGES;
type RegisterFormInputs = {
  usernameInput: HTMLInputElement;
  passwordInput: HTMLInputElement;
  confirmPasswordInput: HTMLInputElement;
  tokenInput?: HTMLInputElement;
  emailInput?: HTMLInputElement;
  termsInput?: HTMLInputElement;
};

type FormData = {
  username: string;
  password: string;
  token?: string;
  email?: string;
  terms?: boolean;
  clientSecret: string;
};

const pickStages = (uiaFlows: UIAFlow[], formData: FormData): string[] => {
  const pickedStages: string[] = [];
  if (formData.token) pickedStages.push(AuthType.RegistrationToken);
  if (formData.email) pickedStages.push(AuthType.Email);
  if (formData.terms) pickedStages.push(AuthType.Terms);
  if (hasStageInFlows(uiaFlows, AuthType.Recaptcha)) {
    pickedStages.push(AuthType.Recaptcha);
  }

  return pickedStages;
};

type RegisterUIAFlowProps = {
  formData: FormData;
  flow: UIAFlow;
  authData: IAuthData;
  registerEmailState: AsyncState<RequestEmailTokenResponse, MatrixError>;
  registerEmail: RequestEmailTokenCallback;
  onRegister: (registerReqData: RegisterRequest) => void;
  onPollRegister: (registerReqData: RegisterRequest) => Promise<void>;
  onCancel: () => void;
};
function RegisterUIAFlow({
  formData,
  flow,
  authData,
  registerEmailState,
  registerEmail,
  onRegister,
  onPollRegister,
  onCancel,
}: RegisterUIAFlowProps) {
  const completed = useUIACompleted(authData);
  const { getStageToComplete } = useUIAFlow(authData, flow);

  const stageToComplete = getStageToComplete();

  const handleAuthDict = useCallback(
    (authDict: AuthDict) => {
      const { password, username } = formData;
      onRegister({
        auth: authDict,
        password,
        username,
        initial_device_display_name: 'Cinny Web',
      });
    },
    [onRegister, formData],
  );

  const handlePoll = useCallback(
    (authDict: AuthDict) => {
      const { password, username } = formData;
      return onPollRegister({
        auth: authDict,
        password,
        username,
        initial_device_display_name: 'Cinny Web',
      });
    },
    [onPollRegister, formData],
  );

  const handleCancel = onCancel;

  if (!stageToComplete) return null;
  return (
    <UIAFlowOverlay
      currentStep={completed.length + 1}
      stepCount={flow.stages.length}
      onCancel={handleCancel}
    >
      {stageToComplete.type === AuthType.RegistrationToken && (
        <RegistrationTokenStageDialog
          token={formData.token}
          stageData={stageToComplete}
          submitAuthDict={handleAuthDict}
          onCancel={handleCancel}
        />
      )}
      {stageToComplete.type === AuthType.Terms && (
        <AutoTermsStageDialog
          stageData={stageToComplete}
          submitAuthDict={handleAuthDict}
          onCancel={handleCancel}
        />
      )}
      {stageToComplete.type === AuthType.Recaptcha && (
        <ReCaptchaStageDialog
          stageData={stageToComplete}
          submitAuthDict={handleAuthDict}
          onCancel={handleCancel}
        />
      )}
      {stageToComplete.type === AuthType.Email && (
        <EmailStageDialog
          email={formData.email}
          clientSecret={formData.clientSecret}
          stageData={stageToComplete}
          requestEmailToken={registerEmail}
          emailTokenState={registerEmailState}
          submitAuthDict={handleAuthDict}
          pollAuthDict={handlePoll}
          onCancel={handleCancel}
        />
      )}
      {stageToComplete.type === AuthType.Dummy && (
        <AutoDummyStageDialog
          stageData={stageToComplete}
          submitAuthDict={handleAuthDict}
          onCancel={handleCancel}
        />
      )}
      {/*
        Catch-all. Any stage without a native dialog above — m.login.msisdn, a
        server-specific stage, anything added to the spec after this was
        written — is handed to the homeserver's own fallback page instead of
        rendering nothing and leaving the user stuck on a blank overlay.
      */}
      {!NATIVE_REGISTER_STAGES.includes(stageToComplete.type) && (
        <FallbackStageDialog
          stageData={stageToComplete}
          submitAuthDict={handleAuthDict}
          onCancel={handleCancel}
        />
      )}
    </UIAFlowOverlay>
  );
}

type PasswordRegisterFormProps = {
  authData: IAuthData;
  uiaFlows: UIAFlow[];
  defaultUsername?: string;
  defaultEmail?: string;
  defaultRegisterToken?: string;
};
export function PasswordRegisterForm({
  authData,
  uiaFlows,
  defaultUsername,
  defaultEmail,
  defaultRegisterToken,
}: PasswordRegisterFormProps) {
  const serverDiscovery = useAutoDiscoveryInfo();
  const baseUrl = serverDiscovery['m.homeserver'].base_url;
  const mx = useMemo(() => createClient({ baseUrl }), [baseUrl]);
  const params = useUIAParams(authData);
  const termUrl = getLoginTermUrl(params);
  const [formData, setFormData] = useState<FormData>();

  const [ongoingFlow, setOngoingFlow] = useState<UIAFlow>();

  const [registerEmailState, registerEmail, resetRegisterEmail] = useRegisterEmail(mx);

  const alive = useAlive();
  // Numbers each register request; an answer is applied only if no newer request
  // (or a cancel) came after it.
  const registerReqRef = useRef(0);
  const [registerState, setRegisterState] = useState<AsyncState<RegisterResult, MatrixError>>({
    status: AsyncStatus.Idle,
  });
  const handleRegister = useCallback(
    async (registerReqData: RegisterRequest) => {
      registerReqRef.current += 1;
      const req = registerReqRef.current;
      setRegisterState({ status: AsyncStatus.Loading });
      try {
        const data = await register(mx, registerReqData);
        if (alive() && req === registerReqRef.current) {
          setRegisterState({ status: AsyncStatus.Success, data });
        }
      } catch (e) {
        if (alive() && req === registerReqRef.current) {
          setRegisterState({ status: AsyncStatus.Error, error: e as MatrixError });
        }
      }
    },
    [mx, alive],
  );

  // Background retry of the email stage while the person is in their inbox. It
  // changes the UI only once the server moves on (link opened, account created),
  // so there is no spinner and no "not verified yet" error while waiting.
  const handlePollRegister = useCallback(
    async (registerReqData: RegisterRequest) => {
      const req = registerReqRef.current;
      try {
        const data = await register(mx, registerReqData);
        if (stillWaitingForEmail(data[0]) || !alive() || req !== registerReqRef.current) {
          return;
        }
        setRegisterState({ status: AsyncStatus.Success, data });
      } catch {
        // Retried on the next tick; a real error shows on "I Clicked the Link".
      }
    },
    [mx, alive],
  );

  // Back to the filled form. The form's own UIA session (authData.session) is
  // kept, so a registration token the server already accepted is not spent again.
  const handleCancelFlow = useCallback(() => {
    registerReqRef.current += 1;
    setOngoingFlow(undefined);
    setRegisterState({ status: AsyncStatus.Idle });
    resetRegisterEmail();
  }, [resetRegisterEmail]);

  // Live checks, so a taken name or a bad token shows next to its field instead
  // of after Register.
  const [usernameStatus, setUsernameStatus] = useState<UsernameAvailability>();
  const [tokenStatus, setTokenStatus] = useState<TokenValidity>();
  const [emailSuggestion, setEmailSuggestion] = useState<string | undefined>(() =>
    defaultEmail ? suggestEmailFix(defaultEmail.trim()) : undefined,
  );
  const usernameAbort = useRef<AbortController>(undefined);
  const tokenAbort = useRef<AbortController>(undefined);
  const emailInputRef = useRef<HTMLInputElement>(null);

  const checkUsername = useDebounce(
    useCallback(
      (username: string) => {
        usernameAbort.current?.abort();
        if (!username) {
          setUsernameStatus(undefined);
          return;
        }
        const ctrl = new AbortController();
        usernameAbort.current = ctrl;
        checkUsernameAvailable(mx, username, ctrl.signal).then((st) => {
          if (!ctrl.signal.aborted) {
            setUsernameStatus(st);
          }
        });
      },
      [mx],
    ),
    { wait: LIVE_CHECK_DEBOUNCE_MS },
  );
  // After a pause in typing, not on blur: on blur the line appeared between the
  // mousedown and mouseup of a click on Register, pushed the button down, and
  // the click was lost.
  const checkEmail = useDebounce(
    // Reads the field, not the typed value: a pick of the suggestion meanwhile
    // has already replaced it.
    useCallback(() => {
      setEmailSuggestion(suggestEmailFix(emailInputRef.current?.value.trim() ?? ''));
    }, []),
    { wait: LIVE_CHECK_DEBOUNCE_MS },
  );
  const checkToken = useDebounce(
    useCallback(
      (token: string) => {
        tokenAbort.current?.abort();
        if (!token) {
          setTokenStatus(undefined);
          return;
        }
        const ctrl = new AbortController();
        tokenAbort.current = ctrl;
        checkRegistrationToken(mx, token, ctrl.signal).then((st) => {
          if (!ctrl.signal.aborted) {
            setTokenStatus(st);
          }
        });
      },
      [mx],
    ),
    { wait: LIVE_CHECK_DEBOUNCE_MS },
  );
  useEffect(() => {
    if (defaultRegisterToken) {
      checkToken(defaultRegisterToken.trim());
    }
  }, [defaultRegisterToken, checkToken]);
  useEffect(() => {
    if (defaultUsername) {
      checkUsername(defaultUsername.trim());
    }
  }, [defaultUsername, checkUsername]);
  useEffect(
    () => () => {
      usernameAbort.current?.abort();
      tokenAbort.current?.abort();
    },
    [],
  );
  const [ongoingAuthData, customRegisterResp] =
    registerState.status === AsyncStatus.Success ? registerState.data : [];
  const registerError =
    registerState.status === AsyncStatus.Error ? registerState.error : undefined;

  useRegisterComplete(customRegisterResp);

  const handleSubmit: ChangeEventHandler<HTMLFormElement> = (evt) => {
    evt.preventDefault();
    const {
      usernameInput,
      passwordInput,
      confirmPasswordInput,
      emailInput,
      tokenInput,
      termsInput,
    } = evt.target as HTMLFormElement & RegisterFormInputs;
    const token = tokenInput?.value.trim();
    const username = usernameInput.value.trim();
    const password = passwordInput.value;
    const confirmPassword = confirmPasswordInput.value;
    if (password !== confirmPassword) {
      return;
    }
    const email = emailInput?.value.trim();
    const terms = termsInput?.value === 'on';

    if (!username) {
      usernameInput.focus();
      return;
    }
    if (usernameStatus === 'taken' || usernameStatus === 'invalid') {
      usernameInput.focus();
      return;
    }
    if (token && tokenStatus === 'invalid') {
      tokenInput?.focus();
      return;
    }

    const fData: FormData = {
      username,
      password,
      token,
      email,
      terms,
      clientSecret: mx.generateClientSecret(),
    };
    const pickedStages = pickStages(uiaFlows, fData);
    const pickedFlow = getUIAFlowForStages(uiaFlows, pickedStages);
    setOngoingFlow(pickedFlow);
    setFormData(fData);
    handleRegister({
      username,
      password,
      auth: {
        session: authData.session,
      },
      initial_device_display_name: 'Cinny Web',
    });
  };

  return (
    <>
      <Box as="form" onSubmit={handleSubmit} direction="Inherit" gap="400">
        <Box direction="Column" gap="100">
          <Text as="label" size="L400" priority="300">
            Username
          </Text>
          <Input
            aria-label="Username"
            variant="Background"
            defaultValue={defaultUsername}
            name="usernameInput"
            size="500"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => {
              setUsernameStatus(undefined);
              checkUsername(e.currentTarget.value.trim());
            }}
            outlined
            required
          />
          {usernameStatus === 'available' && <FieldHint message="This username is available." />}
          {usernameStatus === 'taken' && !registerError && (
            <FieldError message="This username is already taken." />
          )}
          {usernameStatus === 'invalid' && !registerError && (
            <FieldError message="Use only lowercase letters, numbers and . _ = - /" />
          )}
          {registerError?.errcode === RegisterError.UserTaken && (
            <FieldError message="This username is already taken." />
          )}
          {registerError?.errcode === RegisterError.UserInvalid && (
            <FieldError message="This username contains invalid characters." />
          )}
          {registerError?.errcode === RegisterError.UserExclusive && (
            <FieldError message="This username is reserved." />
          )}
        </Box>
        <ConfirmPasswordMatch initialValue>
          {(match, doMatch, passRef, confPassRef) => (
            <>
              <Box direction="Column" gap="100">
                <Text as="label" size="L400" priority="300">
                  Password
                </Text>
                <PasswordInput
                  aria-label="Password"
                  ref={passRef}
                  onChange={doMatch}
                  name="passwordInput"
                  autoComplete="new-password"
                  variant="Background"
                  size="500"
                  outlined
                  required
                />
                {registerError?.errcode === RegisterError.PasswordWeak && (
                  <FieldError
                    message={
                      registerError.data.error ??
                      'Weak Password. Password rejected by server please choosing more strong Password.'
                    }
                  />
                )}
                {registerError?.errcode === RegisterError.PasswordShort && (
                  <FieldError
                    message={
                      registerError.data.error ??
                      'Short Password. Password rejected by server please choosing more long Password.'
                    }
                  />
                )}
              </Box>
              <Box direction="Column" gap="100">
                <Text as="label" size="L400" priority="300">
                  Confirm Password
                </Text>
                <PasswordInput
                  aria-label="Confirm Password"
                  ref={confPassRef}
                  onChange={doMatch}
                  name="confirmPasswordInput"
                  autoComplete="new-password"
                  variant="Background"
                  size="500"
                  style={{ color: match ? undefined : color.Critical.Main }}
                  outlined
                  required
                />
                {!match && <FieldError message="The passwords do not match." />}
              </Box>
            </>
          )}
        </ConfirmPasswordMatch>
        {hasStageInFlows(uiaFlows, AuthType.RegistrationToken) && (
          <Box direction="Column" gap="100">
            <Text as="label" size="L400" priority="300">
              {requiredStageInFlows(uiaFlows, AuthType.RegistrationToken)
                ? 'Registration Token'
                : 'Registration Token (Optional)'}
            </Text>
            <Input
              aria-label="Registration token"
              variant="Background"
              defaultValue={defaultRegisterToken}
              name="tokenInput"
              size="500"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => {
                setTokenStatus(undefined);
                checkToken(e.currentTarget.value.trim());
              }}
              required={requiredStageInFlows(uiaFlows, AuthType.RegistrationToken)}
              outlined
            />
            {tokenStatus === 'valid' && <FieldHint message="Token is valid." />}
            {tokenStatus === 'invalid' && (
              <FieldError message="This token is wrong, expired or used up. Check for typos or ask your admin for a new one." />
            )}
          </Box>
        )}
        {hasStageInFlows(uiaFlows, AuthType.Email) && (
          <Box direction="Column" gap="100">
            <Text as="label" size="L400" priority="300">
              {requiredStageInFlows(uiaFlows, AuthType.Email) ? 'Email' : 'Email (Optional)'}
            </Text>
            <Input
              aria-label="Email"
              variant="Background"
              defaultValue={defaultEmail}
              name="emailInput"
              ref={emailInputRef}
              type="email"
              autoComplete="email"
              size="500"
              onChange={() => checkEmail()}
              required={requiredStageInFlows(uiaFlows, AuthType.Email)}
              outlined
            />
            {emailSuggestion && (
              <Text size="T300">
                Did you mean{' '}
                <Button
                  type="button"
                  size="300"
                  variant="Primary"
                  fill="None"
                  onClick={() => {
                    if (emailInputRef.current) {
                      emailInputRef.current.value = emailSuggestion;
                    }
                    setEmailSuggestion(undefined);
                  }}
                >
                  <Text as="span" size="B300">
                    {emailSuggestion}
                  </Text>
                </Button>
                ?
              </Text>
            )}
            {!requiredStageInFlows(uiaFlows, AuthType.Email) && (
              <Text size="T200" priority="300">
                Lets you reset your password if you forget it. We send a confirmation link.
              </Text>
            )}
          </Box>
        )}

        {hasStageInFlows(uiaFlows, AuthType.Terms) && termUrl && (
          <Box alignItems="Center" gap="200">
            <Checkbox
              aria-label="I accept the terms and conditions"
              name="termsInput"
              size="300"
              variant="Primary"
              required
            />
            <Text size="T300">
              I accept server{' '}
              <a href={termUrl} target="_blank" rel="noreferrer">
                Terms and Conditions
              </a>
              .
            </Text>
          </Box>
        )}
        {registerError?.errcode === RegisterError.RateLimited && (
          <FieldError message="Failed to register. Your register request has been rate-limited by server, Please try after some time." />
        )}
        {registerError?.errcode === RegisterError.Forbidden && (
          <FieldError message="Failed to register. The homeserver does not permit registration." />
        )}
        {registerError?.errcode === RegisterError.InvalidRequest && (
          <FieldError message="Failed to register. Invalid request." />
        )}
        {registerError?.errcode === RegisterError.Unknown && (
          <FieldError message={registerError.data.error ?? 'Failed to register. Unknown Reason.'} />
        )}
        <span data-spacing-node />
        <Button variant="Primary" size="500" type="submit">
          <Text as="span" size="B500">
            Register
          </Text>
        </Button>
      </Box>
      {registerState.status === AsyncStatus.Success &&
        formData &&
        ongoingFlow &&
        ongoingAuthData && (
          <RegisterUIAFlow
            formData={formData}
            flow={ongoingFlow}
            authData={ongoingAuthData}
            registerEmail={registerEmail}
            registerEmailState={registerEmailState}
            onRegister={handleRegister}
            onPollRegister={handlePollRegister}
            onCancel={handleCancelFlow}
          />
        )}
      {registerState.status === AsyncStatus.Loading && (
        <Overlay open backdrop={<OverlayBackdrop />}>
          <OverlayCenter>
            <Spinner variant="Secondary" size="600" />
          </OverlayCenter>
        </Overlay>
      )}
    </>
  );
}
