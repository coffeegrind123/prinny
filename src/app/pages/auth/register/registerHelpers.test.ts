import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientPrefix, IAuthData, MatrixError } from 'matrix-js-sdk';
import type { MatrixClient } from 'matrix-js-sdk';
import {
  checkRegistrationToken,
  checkUsernameAvailable,
  describeEmailTokenError,
  describeTokenStageError,
  startEmailPoll,
  stillWaitingForEmail,
  suggestEmailFix,
  typoDistance,
} from './registerHelpers';

const client = (request: (...args: unknown[]) => Promise<unknown>) => {
  const fn = vi.fn(request);
  return { mx: { http: { request: fn } } as unknown as MatrixClient, request: fn };
};

describe('typoDistance', () => {
  it('counts a swap of neighbouring letters as one edit', () => {
    expect(typoDistance('gmial', 'gmail')).toBe(1);
  });

  it('counts insertions, deletions and substitutions', () => {
    expect(typoDistance('gmai', 'gmail')).toBe(1);
    expect(typoDistance('gmaill', 'gmail')).toBe(1);
    expect(typoDistance('gnail', 'gmail')).toBe(1);
    expect(typoDistance('', 'abc')).toBe(3);
    expect(typoDistance('outlook', 'outlook')).toBe(0);
  });
});

describe('suggestEmailFix', () => {
  it.each([
    ['me@gmial.com', 'me@gmail.com'],
    ['me@gmai.com', 'me@gmail.com'],
    ['me@hotmial.com', 'me@hotmail.com'],
    ['me@outlok.com', 'me@outlook.com'],
    ['me@gmail.con', 'me@gmail.com'],
    ['me@yahoo.cm', 'me@yahoo.com'],
    ['Me.Name@GMIAL.COM', 'Me.Name@gmail.com'],
    ['a@b@gmial.com', 'a@b@gmail.com'],
  ])('suggests a fix for %s', (input, expected) => {
    expect(suggestEmailFix(input)).toBe(expected);
  });

  it.each([
    ['a provider spelled right', 'me@gmail.com'],
    ['a real lookalike of gmail', 'me@ymail.com'],
    ['another real lookalike', 'me@mail.com'],
    ['a country domain of a provider', 'me@yahoo.ca'],
    ['another country domain', 'me@outlook.de'],
    ['a two-part country domain', 'me@yahoo.co.uk'],
    ['a custom domain', 'me@example.org'],
    ['a short name with no near provider', 'me@aim.com'],
    ['no @', 'gmial.com'],
    ['nothing before @', '@gmial.com'],
    ['no TLD', 'me@gmial'],
    ['a trailing dot', 'me@gmial.'],
    ['an empty string', ''],
  ])('does not suggest for %s', (_name, input) => {
    expect(suggestEmailFix(input)).toBeUndefined();
  });
});

describe('describeEmailTokenError', () => {
  it('explains a 500 as a likely typo and names the address', () => {
    const err = new MatrixError(
      { errcode: 'M_UNKNOWN', error: 'An error was encountered when sending the email' },
      500,
    );
    const { title, message } = describeEmailTokenError(err, 'me@exmaple.com');
    expect(title).toBe('Could not send the email');
    expect(message).toContain('“me@exmaple.com”');
    expect(message).toContain('typo');
  });

  it('gives an address already in use its own wording', () => {
    const err = new MatrixError({ errcode: 'M_THREEPID_IN_USE' }, 400);
    expect(describeEmailTokenError(err, 'a@b.c').title).toBe('Email already in use');
  });

  it('keeps the server wait time for a rate limit', () => {
    const err = new MatrixError({ errcode: 'M_LIMIT_EXCEEDED', retry_after_ms: 5000 }, 429);
    expect(describeEmailTokenError(err, 'a@b.c').message).toBe(
      'Too many requests. Try again in 5 seconds.',
    );
  });

  it('does not call a 4xx it does not know a typo', () => {
    const err = new MatrixError({ errcode: 'M_SOMETHING', error: 'Server says no' }, 400);
    const { message } = describeEmailTokenError(err, 'a@b.c');
    expect(message).toBe('Server says no');
  });

  it('works without an address', () => {
    const err = new MatrixError({ errcode: 'M_UNKNOWN' }, 502);
    expect(describeEmailTokenError(err, undefined).message).toContain('that address');
  });
});

describe('describeTokenStageError', () => {
  it.each(['M_UNAUTHORIZED', 'M_FORBIDDEN'])('explains %s as a rejected token', (code) => {
    expect(describeTokenStageError(code, 'Invalid token').title).toBe('Token not accepted');
  });

  it("shows the server's own sentence for anything else", () => {
    expect(describeTokenStageError('M_UNKNOWN', 'Server says no').message).toBe('Server says no');
  });
});

describe('checkRegistrationToken', () => {
  it('asks the v1 validity endpoint with the token', async () => {
    const { mx, request } = client(async () => ({ valid: true }));
    const signal = new AbortController().signal;
    expect(await checkRegistrationToken(mx, 'abc', signal)).toBe('valid');
    expect(request).toHaveBeenCalledWith(
      'GET',
      '/register/m.login.registration_token/validity',
      { token: 'abc' },
      undefined,
      { prefix: ClientPrefix.V1, abortSignal: signal },
    );
  });

  it('reports invalid only on an explicit false', async () => {
    expect(await checkRegistrationToken(client(async () => ({ valid: false })).mx, 'x')).toBe(
      'invalid',
    );
    expect(await checkRegistrationToken(client(async () => ({})).mx, 'x')).toBe('unknown');
  });

  it.each([
    ['a server without the endpoint', new MatrixError({ errcode: 'M_UNRECOGNIZED' }, 404)],
    ['a rate limit', new MatrixError({ errcode: 'M_LIMIT_EXCEEDED' }, 429)],
    ['a network failure', new TypeError('Failed to fetch')],
  ])('reports unknown for %s', async (_name, error) => {
    expect(await checkRegistrationToken(client(async () => Promise.reject(error)).mx, 'x')).toBe(
      'unknown',
    );
  });
});

describe('checkUsernameAvailable', () => {
  it('asks the v3 availability endpoint with the username', async () => {
    const { mx, request } = client(async () => ({ available: true }));
    expect(await checkUsernameAvailable(mx, 'alice')).toBe('available');
    expect(request).toHaveBeenCalledWith(
      'GET',
      '/register/available',
      { username: 'alice' },
      undefined,
      { abortSignal: undefined },
    );
  });

  it.each([
    ['M_USER_IN_USE', 'taken'],
    ['M_EXCLUSIVE', 'taken'],
    ['M_INVALID_USERNAME', 'invalid'],
    ['M_LIMIT_EXCEEDED', 'unknown'],
  ])('maps %s to %s', async (errcode, expected) => {
    const { mx } = client(async () => Promise.reject(new MatrixError({ errcode }, 400)));
    expect(await checkUsernameAvailable(mx, 'alice')).toBe(expected);
  });

  it('reports unknown for a network failure', async () => {
    const { mx } = client(async () => Promise.reject(new TypeError('Failed to fetch')));
    expect(await checkUsernameAvailable(mx, 'alice')).toBe('unknown');
  });
});

describe('stillWaitingForEmail', () => {
  const challenge = (completed?: string[]) => ({ session: 's', flows: [], completed }) as IAuthData;

  it('waits while email is not among the completed stages', () => {
    expect(stillWaitingForEmail(challenge(['m.login.registration_token']))).toBe(true);
    expect(stillWaitingForEmail(challenge())).toBe(true);
  });

  it('moves on once email is completed or the account exists', () => {
    expect(stillWaitingForEmail(challenge(['m.login.email.identity']))).toBe(false);
    expect(stillWaitingForEmail(undefined)).toBe(false);
  });
});

describe('startEmailPoll', () => {
  let visibility: DocumentVisibilityState;
  let docTarget: EventTarget;
  let doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    docTarget = new EventTarget();
    doc = {
      get visibilityState() {
        return visibility;
      },
      addEventListener: docTarget.addEventListener.bind(docTarget),
      removeEventListener: docTarget.removeEventListener.bind(docTarget),
    } as typeof doc;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const win = () => {
    const target = new EventTarget();
    return {
      target,
      win: {
        setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
        clearInterval: (id: number) => clearInterval(id),
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
      } as unknown as Window,
    };
  };

  it('polls on every interval and stops when told', async () => {
    const poll = vi.fn(async () => undefined);
    const { win: w } = win();
    const stop = startEmailPoll(poll, 1000, w, doc);

    await vi.advanceTimersByTimeAsync(3000);
    expect(poll).toHaveBeenCalledTimes(3);

    stop();
    await vi.advanceTimersByTimeAsync(3000);
    expect(poll).toHaveBeenCalledTimes(3);
  });

  it('polls at once on focus or when the page becomes visible', async () => {
    const poll = vi.fn(async () => undefined);
    const { win: w, target } = win();
    const stop = startEmailPoll(poll, 60000, w, doc);

    target.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(poll).toHaveBeenCalledTimes(1);

    docTarget.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(poll).toHaveBeenCalledTimes(2);

    visibility = 'hidden';
    docTarget.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(poll).toHaveBeenCalledTimes(2);

    stop();
    target.dispatchEvent(new Event('focus'));
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it('never runs two polls at once, and survives a failing poll', async () => {
    let finish: () => void = () => undefined;
    const poll = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          finish = () => reject(new Error('network'));
        }),
    );
    const { win: w } = win();
    const stop = startEmailPoll(poll, 1000, w, doc);

    await vi.advanceTimersByTimeAsync(3000);
    expect(poll).toHaveBeenCalledTimes(1);

    finish();
    await vi.advanceTimersByTimeAsync(1000);
    expect(poll).toHaveBeenCalledTimes(2);
    stop();
  });
});
