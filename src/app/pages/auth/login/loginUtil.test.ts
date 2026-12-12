import { describe, expect, it } from 'vitest';
import { LoginError, accountStateLoginError, getAccountStateMessage } from './loginUtil';

describe('account-state login errors', () => {
  it.each([
    ['M_USER_DEACTIVATED', LoginError.UserDeactivated],
    ['M_USER_LOCKED', LoginError.UserLocked],
    ['M_USER_SUSPENDED', LoginError.UserSuspended],
    ['ORG.MATRIX.MSC3866_USER_AWAITING_APPROVAL', LoginError.AwaitingApproval],
    ['M_CONSENT_NOT_GIVEN', LoginError.ConsentRequired],
  ])('maps %s to its own message', (errcode, loginError) => {
    expect(accountStateLoginError(errcode)).toBe(loginError);
    expect(getAccountStateMessage(loginError)).toBeTruthy();
  });

  it('leaves a wrong password and inherited names alone', () => {
    expect(accountStateLoginError('M_FORBIDDEN')).toBeUndefined();
    expect(accountStateLoginError('constructor')).toBeUndefined();
    expect(getAccountStateMessage(LoginError.Forbidden)).toBeUndefined();
  });
});
