import { MatrixError } from 'matrix-js-sdk';

// Survives the reload that follows a hard logout, which clears localStorage.
const LOGOUT_REASON_KEY = 'prinny.logout-reason';

const GENERIC_REASON = 'The server ended this session.';

/** The reason the server gave when it ended the session (the error of its M_UNKNOWN_TOKEN). */
export const logoutReason = (error: unknown): string => {
  const data: { error?: unknown } =
    error instanceof MatrixError && typeof error.data === 'object' && error.data !== null
      ? error.data
      : {};
  return typeof data.error === 'string' && data.error !== '' ? data.error : GENERIC_REASON;
};

export const rememberLogoutReason = (reason: string): void => {
  try {
    window.sessionStorage.setItem(LOGOUT_REASON_KEY, reason);
  } catch {
    // Storage unavailable: the login page just shows no notice.
  }
};

/** The reason a hard logout left for the login page; read once. */
export const takeLogoutReason = (): string | undefined => {
  try {
    const reason = window.sessionStorage.getItem(LOGOUT_REASON_KEY) ?? undefined;
    window.sessionStorage.removeItem(LOGOUT_REASON_KEY);
    return reason;
  } catch {
    return undefined;
  }
};
