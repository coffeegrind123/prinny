import {
  AuthType,
  ClientPrefix,
  IAuthData,
  MatrixClient,
  MatrixError,
  Method,
} from 'matrix-js-sdk';
import { ErrorCode } from '../../../cs-errorcode';
import { errorMessage } from '../../../utils/errorMessage';

export type FriendlyError = { title: string; message: string };

const HTTP_SERVER_ERROR = 500;

/**
 * Turns a failed `register/email/requestToken` into something a person can act on.
 *
 * Synapse answers every SMTP failure (usually the relay rejecting the recipient,
 * i.e. a mistyped address) with a bare 500 M_UNKNOWN "An error was encountered
 * when sending the email", which on its own reads like a server outage. Only a
 * server-side failure is explained as a likely typo; a lost connection or an
 * errcode we don't know keeps the generic wording.
 */
export const describeEmailTokenError = (
  err: MatrixError | undefined,
  email: string | undefined,
): FriendlyError => {
  const address = email ? `“${email}”` : 'that address';
  switch (err?.errcode) {
    case ErrorCode.M_THREEPID_IN_USE:
      return {
        title: 'Email already in use',
        message: `${address} is already linked to another account. Use a different email, or sign in to that account instead.`,
      };
    case ErrorCode.M_THREEPID_DENIED:
      return {
        title: 'Email not allowed',
        message: `This server does not accept registrations from ${address}. Try another email.`,
      };
    case ErrorCode.M_INVALID_PARAM:
    case ErrorCode.M_BAD_JSON:
    case 'M_INVALID_EMAIL':
      return {
        title: 'Check your email',
        message: `${address} does not look like a valid email address.`,
      };
    case ErrorCode.M_LIMIT_EXCEEDED:
      return {
        title: 'Too many attempts',
        message: errorMessage(
          err,
          'Too many verification emails were requested. Wait a minute, then try again.',
        ),
      };
    case 'M_THREEPID_MEDIUM_NOT_SUPPORTED':
    case ErrorCode.M_SERVER_NOT_TRUSTED:
      return {
        title: 'Email verification unavailable',
        message: 'This server cannot send verification emails right now.',
      };
    default:
      break;
  }

  if (err?.httpStatus !== undefined && err.httpStatus >= HTTP_SERVER_ERROR) {
    return {
      title: 'Could not send the email',
      message: `The mail server could not deliver to ${address}. This almost always means a typo in the address, so check it and try again.`,
    };
  }

  return {
    title: 'Could not send the email',
    message: errorMessage(err, 'Failed to send the verification email.'),
  };
};

export const describeTokenStageError = (errorCode: string, error?: string): FriendlyError => {
  if (errorCode === ErrorCode.M_UNAUTHORIZED || errorCode === ErrorCode.M_FORBIDDEN) {
    return {
      title: 'Token not accepted',
      message:
        'This registration token is wrong, expired, or already used up. Check it for typos or ask your server admin for a new one.',
    };
  }
  return {
    title: 'Registration token',
    message: errorMessage({ errcode: errorCode, error }, 'The registration token was rejected.'),
  };
};

/**
 * Providers we suggest when an address is one slip away from them. Kept to
 * global ones; a local provider is simply never suggested.
 */
const SUGGESTED_PROVIDERS = [
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'icloud.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'yandex.com',
  'zoho.com',
];

/** Real domains that sit one slip away from a suggested one ("ymail" vs "gmail"). */
const REAL_LOOKALIKES = ['ymail.com', 'mail.com', 'email.com', 'gmx.com', 'me.com', 'mac.com'];

/** Slips of ".com". Only used when the provider name itself is spelled right. */
const COM_TYPOS = ['con', 'cm', 'co', 'cpm', 'vom', 'xom', 'comm', 'om', 'cim', 'coom'];

/**
 * Optimal string alignment distance: insertions, deletions, substitutions and
 * swaps of two neighbouring letters each cost 1, so "gmial" is 1 from "gmail".
 */
export const typoDistance = (a: string, b: string): number => {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
};

// Short names have many real neighbours, so they get fewer edits.
const allowedEdits = (name: string): number => {
  if (name.length <= 3) {
    return 0;
  }
  if (name.length <= 6) {
    return 1;
  }
  return 2;
};

const splitDomain = (domain: string): [string, string] | undefined => {
  const dot = domain.lastIndexOf('.');
  if (dot < 1 || dot === domain.length - 1) {
    return undefined;
  }
  return [domain.slice(0, dot), domain.slice(dot + 1)];
};

/**
 * "x@gmial.com" -> "x@gmail.com", "x@gmail.con" -> "x@gmail.com".
 *
 * The provider name and the TLD are compared separately, and the TLD must match
 * exactly unless it is a slip of ".com". Comparing whole domains would offer
 * "yahoo.com" for the real "yahoo.ca" (two edits). An ambiguous slip (two
 * providers equally close) gets no suggestion.
 */
export const suggestEmailFix = (email: string): string | undefined => {
  const at = email.lastIndexOf('@');
  if (at < 1) {
    return undefined;
  }
  const domain = email.slice(at + 1).toLowerCase();
  if (SUGGESTED_PROVIDERS.includes(domain) || REAL_LOOKALIKES.includes(domain)) {
    return undefined;
  }
  const parts = splitDomain(domain);
  if (!parts) {
    return undefined;
  }
  const [name, tld] = parts;

  let best: string | undefined;
  let bestDist = Infinity;
  let tied = false;
  SUGGESTED_PROVIDERS.forEach((provider) => {
    const [pName, pTld] = splitDomain(provider) as [string, string];
    const tldOk = tld === pTld || (pTld === 'com' && COM_TYPOS.includes(tld));
    if (!tldOk) {
      return;
    }
    const dist = typoDistance(name, pName);
    if (dist > allowedEdits(pName)) {
      return;
    }
    if (dist < bestDist) {
      bestDist = dist;
      best = provider;
      tied = false;
    } else if (dist === bestDist) {
      tied = true;
    }
  });

  if (!best || tied) {
    return undefined;
  }
  return `${email.slice(0, at)}@${best}`;
};

export type TokenValidity = 'valid' | 'invalid' | 'unknown';

/**
 * `GET /v1/register/m.login.registration_token/validity` (spec v1.2). Anything
 * other than a clear yes or no, including a server without the endpoint, is
 * 'unknown' and never blocks the form.
 */
export const checkRegistrationToken = async (
  mx: MatrixClient,
  token: string,
  signal?: AbortSignal,
): Promise<TokenValidity> => {
  try {
    const res = await mx.http.request<{ valid?: unknown }>(
      Method.Get,
      '/register/m.login.registration_token/validity',
      { token },
      undefined,
      { prefix: ClientPrefix.V1, abortSignal: signal },
    );
    if (res.valid === true) {
      return 'valid';
    }
    if (res.valid === false) {
      return 'invalid';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
};

export type UsernameAvailability = 'available' | 'taken' | 'invalid' | 'unknown';

/** `GET /v3/register/available`. Rate limits and outages are 'unknown'. */
export const checkUsernameAvailable = async (
  mx: MatrixClient,
  username: string,
  signal?: AbortSignal,
): Promise<UsernameAvailability> => {
  try {
    const res = await mx.http.request<{ available?: unknown }>(
      Method.Get,
      '/register/available',
      { username },
      undefined,
      { abortSignal: signal },
    );
    return res.available === true ? 'available' : 'unknown';
  } catch (e) {
    const errcode = (e as MatrixError).errcode;
    if (errcode === ErrorCode.M_USER_IN_USE || errcode === ErrorCode.M_EXCLUSIVE) {
      return 'taken';
    }
    if (errcode === ErrorCode.M_INVALID_USERNAME) {
      return 'invalid';
    }
    return 'unknown';
  }
};

/**
 * Whether a background retry of the email stage should be ignored: the server
 * answered with the same UIA challenge and email is still not among the
 * completed stages. A registered account (no challenge) or a challenge that
 * lists email as completed both mean the person clicked the link.
 */
export const stillWaitingForEmail = (pendingAuth: IAuthData | undefined): boolean =>
  !!pendingAuth && !(pendingAuth.completed ?? []).includes(AuthType.Email);

type PollTarget = Pick<Window, 'setInterval' | 'clearInterval' | 'addEventListener'> &
  Pick<Window, 'removeEventListener'>;
type PollDocument = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

/**
 * Calls `poll` every `intervalMs`, and at once when the window regains focus or
 * becomes visible (the person is back from their inbox). Never runs two polls at
 * the same time. Returns a function that stops it.
 */
export const startEmailPoll = (
  poll: () => Promise<void>,
  intervalMs: number,
  win: PollTarget = window,
  doc: PollDocument = document,
): (() => void) => {
  let inFlight = false;
  const run = () => {
    if (inFlight) {
      return;
    }
    inFlight = true;
    poll()
      .catch(() => undefined)
      .finally(() => {
        inFlight = false;
      });
  };
  const onVisible = () => {
    if (doc.visibilityState === 'visible') {
      run();
    }
  };

  const timer = win.setInterval(run, intervalMs);
  doc.addEventListener('visibilitychange', onVisible);
  win.addEventListener('focus', onVisible);

  return () => {
    win.clearInterval(timer);
    doc.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('focus', onVisible);
  };
};
