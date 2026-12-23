import to from '../../../utils/await-to';
import { LoginRequest, LoginResponse, MatrixError, createClient } from 'matrix-js-sdk';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClientConfig, clientAllowedServer } from '../../../hooks/useClientConfig';
import { autoDiscovery, specVersions } from '../../../cs-api';
import { ErrorCode } from '../../../cs-errorcode';
import {
  deleteAfterLoginRedirectPath,
  getAfterLoginRedirectPath,
} from '../../afterLoginRedirectPath';
import { getHomePath } from '../../pathUtils';
import { completeSignIn } from '../../../../client/accountSwitch';

export enum GetBaseUrlError {
  NotAllow = 'NotAllow',
  NotFound = 'NotFound',
}
export const factoryGetBaseUrl = (clientConfig: ClientConfig, server: string) => {
  const getBaseUrl = async (): Promise<string> => {
    if (!clientAllowedServer(clientConfig, server)) {
      throw new Error(GetBaseUrlError.NotAllow);
    }

    const [, discovery] = await to(autoDiscovery(fetch, server));

    let mxIdBaseUrl: string | undefined;
    const [, discoveryInfo] = discovery ?? [];

    if (discoveryInfo) {
      mxIdBaseUrl = discoveryInfo['m.homeserver'].base_url;
    }

    if (!mxIdBaseUrl) {
      throw new Error(GetBaseUrlError.NotFound);
    }

    // Re-apply the allowlist to the DISCOVERED base URL, not just to the name the
    // user typed. `.well-known/matrix/client` is served by the typed server, so
    // that server chooses `base_url` — and `base_url` is what actually receives
    // the login request. Checking only the typed name meant an allowlisted
    // domain could redirect credentials anywhere, defeating the allowlist in
    // exactly the deployments that rely on it to restrict their users.
    const discoveredHost = (() => {
      try {
        return new URL(mxIdBaseUrl).hostname;
      } catch {
        return undefined;
      }
    })();
    if (!discoveredHost) {
      throw new Error(GetBaseUrlError.NotFound);
    }
    if (!clientAllowedServer(clientConfig, discoveredHost)) {
      throw new Error(GetBaseUrlError.NotAllow);
    }
    const [, versions] = await to(specVersions(fetch, mxIdBaseUrl));
    if (!versions) {
      throw new Error(GetBaseUrlError.NotFound);
    }
    return mxIdBaseUrl;
  };
  return getBaseUrl;
};

export enum LoginError {
  ServerNotAllowed = 'ServerNotAllowed',
  InvalidServer = 'InvalidServer',
  Forbidden = 'Forbidden',
  UserDeactivated = 'UserDeactivated',
  UserLocked = 'UserLocked',
  UserSuspended = 'UserSuspended',
  AwaitingApproval = 'AwaitingApproval',
  ConsentRequired = 'ConsentRequired',
  InvalidRequest = 'InvalidRequest',
  RateLimited = 'RateLimited',
  Unknown = 'Unknown',
}

/** Accounts the server holds back, which a wrong password does not explain. */
const ACCOUNT_STATE_MESSAGES: Record<string, string> = {
  [LoginError.UserDeactivated]: 'This account has been deactivated.',
  [LoginError.UserLocked]: 'This account has been locked by the server.',
  [LoginError.UserSuspended]: 'This account has been suspended by the server.',
  [LoginError.AwaitingApproval]: 'This account is waiting for approval by a server administrator.',
  [LoginError.ConsentRequired]:
    "This account has to accept the server's terms before it can sign in.",
};

export const getAccountStateMessage = (errcode?: string): string | undefined =>
  errcode && Object.prototype.hasOwnProperty.call(ACCOUNT_STATE_MESSAGES, errcode)
    ? ACCOUNT_STATE_MESSAGES[errcode]
    : undefined;

// These errcodes outrank the HTTP status: servers answer them with 401 or 403, which otherwise
// reads as a wrong password.
const ACCOUNT_STATE_ERRORS: Record<string, LoginError> = {
  [ErrorCode.M_USER_DEACTIVATED]: LoginError.UserDeactivated,
  [ErrorCode.M_USER_LOCKED]: LoginError.UserLocked,
  [ErrorCode.M_USER_SUSPENDED]: LoginError.UserSuspended,
  [ErrorCode.ORG_MATRIX_MSC3866_USER_AWAITING_APPROVAL]: LoginError.AwaitingApproval,
  [ErrorCode.M_CONSENT_NOT_GIVEN]: LoginError.ConsentRequired,
};

/** The account-state login error for a server errcode, if it is one. */
export const accountStateLoginError = (errcode?: string): LoginError | undefined =>
  errcode && Object.prototype.hasOwnProperty.call(ACCOUNT_STATE_ERRORS, errcode)
    ? ACCOUNT_STATE_ERRORS[errcode]
    : undefined;

export type CustomLoginResponse = {
  baseUrl: string;
  response: LoginResponse;
};
export const login = async (
  serverBaseUrl: string | (() => Promise<string>),
  data: LoginRequest,
): Promise<CustomLoginResponse> => {
  const [urlError, url] =
    typeof serverBaseUrl === 'function' ? await to(serverBaseUrl()) : [undefined, serverBaseUrl];
  if (urlError) {
    throw new MatrixError({
      errcode:
        urlError.message === GetBaseUrlError.NotAllow
          ? LoginError.ServerNotAllowed
          : LoginError.InvalidServer,
    });
  }

  const mx = createClient({ baseUrl: url });
  const [err, res] = await to<LoginResponse, MatrixError>(mx.loginRequest(data));

  if (err) {
    if (err.httpStatus === 400) {
      throw new MatrixError({
        errcode: LoginError.InvalidRequest,
      });
    }
    if (err.httpStatus === 429) {
      throw new MatrixError({
        errcode: LoginError.RateLimited,
      });
    }
    const accountState = accountStateLoginError(err.errcode);
    if (accountState) {
      throw new MatrixError({
        errcode: accountState,
      });
    }

    if (err.httpStatus === 403) {
      throw new MatrixError({
        errcode: LoginError.Forbidden,
      });
    }

    throw new MatrixError({
      errcode: LoginError.Unknown,
    });
  }
  return {
    baseUrl: url,
    response: res,
  };
};

export const useLoginComplete = (data?: CustomLoginResponse) => {
  const navigate = useNavigate();

  useEffect(() => {
    if (data) {
      const { response: loginRes, baseUrl: loginBaseUrl } = data;
      completeSignIn(
        loginRes.access_token,
        loginRes.device_id,
        loginRes.user_id,
        loginBaseUrl,
      ).then((reloading) => {
        if (reloading) return;
        const afterLoginRedirectUrl = getAfterLoginRedirectPath();
        deleteAfterLoginRedirectPath();
        navigate(afterLoginRedirectUrl ?? getHomePath(), { replace: true });
      });
    }
  }, [data, navigate]);
};
