import { describe, expect, it, vi } from 'vitest';
import type { MatrixClient, ValidatedAuthMetadata } from 'matrix-js-sdk';
import type { RendezvousFailureListener, SignInWithQRFlow } from 'matrix-js-sdk/lib/rendezvous';
import {
  ClientRendezvousFailureReason,
  MSC4108FailureReason,
} from 'matrix-js-sdk/lib/rendezvous/RendezvousFailureReason';
import { RendezvousError } from 'matrix-js-sdk/lib/rendezvous/RendezvousError';
import {
  describeQrFailure,
  isApprovalPageOf,
  normalizeCheckCode,
  QrIntent,
  QrLocalFailure,
  QrLoginController,
  QrLoginDeps,
  QrLoginState,
  QrPhase,
  QrSignInResult,
  randomDeviceId,
  resolveServerUrls,
} from './qrLogin';

const ISSUER = 'https://auth.example.org/';
const METADATA = {
  issuer: ISSUER,
  device_authorization_endpoint: 'https://auth.example.org/oauth2/device',
  grant_types_supported: ['urn:ietf:params:oauth:grant-type:device_code'],
} as unknown as ValidatedAuthMetadata;

const CODE = new Uint8Array([1, 2, 3]);
const SECRETS = { cross_signing: { master_key: 'm' } } as unknown as NonNullable<
  Awaited<ReturnType<SignInWithQRFlow['shareSecrets']>>['secrets']
>;

type FakeFlow = SignInWithQRFlow & {
  calls: string[];
  failWith: (reason: Parameters<RendezvousFailureListener>[0]) => void;
};

const deferred = <T>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

/** A flow that answers like the SDK's, in order, and records what the controller asked of it. */
const fakeFlow = (
  onFailure: RendezvousFailureListener,
  overrides: Partial<SignInWithQRFlow> = {},
): FakeFlow => {
  const calls: string[] = [];
  const record =
    <T>(name: string, value: T) =>
    async (...args: unknown[]) => {
      calls.push(args.length ? `${name}:${JSON.stringify(args[0])}` : name);
      return value;
    };
  return {
    calls,
    failWith: (reason) => onFailure(reason),
    checkCode: '42',
    code: CODE,
    isExistingDevice: false,
    isNewDevice: true,
    generateCode: record('generateCode', undefined),
    negotiateProtocols: record('negotiateProtocols', { serverName: 'example.org' }),
    deviceAuthorizationGrant: record('deviceAuthorizationGrant', {
      verificationUri: 'https://auth.example.org/device?code=X',
      userCode: 'ABCD-EFGH',
    }),
    completeLoginOnNewDevice: record('completeLoginOnNewDevice', {
      access_token: 'AT',
      refresh_token: 'RT',
    }),
    shareSecrets: record('shareSecrets', { secrets: SECRETS }),
    declineLoginOnExistingDevice: record('declineLoginOnExistingDevice', undefined),
    cancel: record('cancel', undefined),
    close: record('close', undefined),
    ...overrides,
  } as FakeFlow;
};

type Harness = {
  controller: QrLoginController;
  states: QrLoginState[];
  flows: FakeFlow[];
  deps: QrLoginDeps;
  signedIn: QrSignInResult[];
};

const setup = (
  intent: QrIntent,
  overrides: Partial<SignInWithQRFlow> = {},
  depOverrides: Partial<QrLoginDeps> = {},
): Harness => {
  const flows: FakeFlow[] = [];
  const states: QrLoginState[] = [];
  const signedIn: QrSignInResult[] = [];
  const make = async (_client: unknown, onFailure: RendezvousFailureListener) => {
    const flow = fakeFlow(onFailure, overrides);
    flows.push(flow);
    return flow;
  };
  const deps: QrLoginDeps = {
    loadRendezvous: async () =>
      ({
        signInByGeneratingQR: make,
        linkNewDeviceByGeneratingQR: make,
      }) as never,
    openApprovalPage: vi.fn(() => true),
    prepareSignIn: vi.fn(async () => ({
      homeserverUrl: 'https://matrix.example.org',
      metadata: METADATA,
      clientId: 'CLIENT',
    })),
    newDeviceId: () => 'NEWDEVICE',
    sleep: async () => undefined,
    ...depOverrides,
  };
  const client = { getAuthMetadata: async () => METADATA } as unknown as MatrixClient;
  const controller = new QrLoginController(
    intent,
    client,
    deps,
    (s) => states.push(s),
    async (r) => {
      signedIn.push(r);
    },
  );
  return { controller, states, flows, deps, signedIn };
};

const phases = (states: QrLoginState[]) => states.map((s) => s.phase);

describe('QR login controller, linking a new device', () => {
  it('shows the code, then waits for the check code before sending anything', async () => {
    const h = setup(QrIntent.Link);
    await h.controller.start();

    expect(phases(h.states)).toEqual([QrPhase.ShowingCode, QrPhase.CheckCode]);
    expect(h.states[0].code).toBe(CODE);
    expect(h.flows[0].calls).toEqual(['negotiateProtocols']);
  });

  it('keeps asking on a wrong check code and sends nothing', async () => {
    const h = setup(QrIntent.Link);
    await h.controller.start();
    await h.controller.submitCheckCode('41');

    expect(h.controller.current).toEqual({ phase: QrPhase.CheckCode, checkCodeMismatch: true });
    expect(h.flows[0].calls).toEqual(['negotiateProtocols']);
  });

  it('on the right code opens our provider page and sends the keys', async () => {
    const h = setup(QrIntent.Link);
    await h.controller.start();
    await h.controller.submitCheckCode(' 4 2 ');

    expect(h.deps.openApprovalPage).toHaveBeenCalledWith('https://auth.example.org/device?code=X');
    expect(phases(h.states).slice(2)).toEqual([QrPhase.Loading, QrPhase.Waiting, QrPhase.Done]);
    expect(h.flows[0].calls).toEqual([
      'negotiateProtocols',
      'deviceAuthorizationGrant',
      'shareSecrets',
    ]);
  });

  it('asks the user to open the page when the browser blocked it', async () => {
    const pending = deferred<{ secrets?: never }>();
    const h = setup(
      QrIntent.Link,
      { shareSecrets: () => pending.promise },
      { openApprovalPage: vi.fn(() => false) },
    );
    await h.controller.start();
    const approving = h.controller.submitCheckCode('42');
    await vi.waitFor(() => expect(h.controller.current.phase).toBe(QrPhase.OpenApproval));

    expect(h.controller.current.approvalUri).toBe('https://auth.example.org/device?code=X');
    h.controller.approvalOpened();
    expect(h.controller.current.phase).toBe(QrPhase.Waiting);

    pending.resolve({});
    await approving;
    expect(h.controller.current.phase).toBe(QrPhase.Done);
  });

  it('refuses an approval page that is not our OAuth provider', async () => {
    const h = setup(QrIntent.Link, {
      deviceAuthorizationGrant: async () => ({ verificationUri: 'https://evil.example/approve' }),
    });
    await h.controller.start();
    await h.controller.submitCheckCode('42');

    expect(h.deps.openApprovalPage).not.toHaveBeenCalled();
    expect(h.controller.current).toEqual({
      phase: QrPhase.Error,
      failure: QrLocalFailure.UntrustedApprovalPage,
    });
    expect(h.flows[0].calls).toContain(`cancel:"${MSC4108FailureReason.UserCancelled}"`);
    expect(h.flows[0].calls).not.toContain('shareSecrets');
  });

  it('declining tells the other device', async () => {
    const h = setup(QrIntent.Link);
    await h.controller.start();
    await h.controller.decline();

    expect(h.flows[0].calls).toContain('declineLoginOnExistingDevice');
  });
});

describe('QR login controller, signing in this device', () => {
  it('prepares the named server, grants with a new device ID and hands back the session', async () => {
    const h = setup(QrIntent.SignIn);
    await h.controller.start();

    expect(h.deps.prepareSignIn).toHaveBeenCalledWith('example.org');
    expect(h.controller.current.phase).toBe(QrPhase.CheckCode);

    await h.controller.submitCheckCode('42');

    expect(h.flows[0].calls).toEqual([
      'negotiateProtocols',
      `deviceAuthorizationGrant:${JSON.stringify({
        metadata: METADATA,
        clientId: 'CLIENT',
        deviceId: 'NEWDEVICE',
      })}`,
      `completeLoginOnNewDevice:${JSON.stringify({ clientId: 'CLIENT' })}`,
      'shareSecrets',
    ]);
    expect(h.states.find((s) => s.phase === QrPhase.Waiting)?.userCode).toBe('ABCD-EFGH');
    expect(h.signedIn).toEqual([
      {
        homeserverUrl: 'https://matrix.example.org',
        identityServerUrl: undefined,
        clientId: 'CLIENT',
        deviceId: 'NEWDEVICE',
        accessToken: 'AT',
        refreshToken: 'RT',
        secrets: SECRETS,
      },
    ]);
    expect(h.controller.current.phase).toBe(QrPhase.Done);
  });

  it('prefers a base URL over a server name', async () => {
    const h = setup(QrIntent.SignIn, {
      negotiateProtocols: async () => ({ serverName: 'a.org', baseUrl: 'https://b.org' }),
    });
    await h.controller.start();
    expect(h.deps.prepareSignIn).toHaveBeenCalledWith('https://b.org');
  });

  it('fails and cancels when the named server cannot be signed in to', async () => {
    const h = setup(
      QrIntent.SignIn,
      {},
      {
        prepareSignIn: vi.fn(async () => {
          throw new Error('no device grant');
        }),
      },
    );
    await h.controller.start();

    expect(h.controller.current).toEqual({
      phase: QrPhase.Error,
      failure: ClientRendezvousFailureReason.HomeserverLacksSupport,
    });
    expect(h.flows[0].calls).toContain(
      `cancel:"${ClientRendezvousFailureReason.HomeserverLacksSupport}"`,
    );
  });

  it('reports the code of a rendezvous error and passes it on', async () => {
    const h = setup(QrIntent.SignIn, {
      negotiateProtocols: async () => {
        throw new RendezvousError('x', ClientRendezvousFailureReason.InsecureChannelDetected);
      },
    });
    await h.controller.start();

    expect(h.controller.current.failure).toBe(
      ClientRendezvousFailureReason.InsecureChannelDetected,
    );
    expect(h.flows[0].calls).toContain(
      `cancel:"${ClientRendezvousFailureReason.InsecureChannelDetected}"`,
    );
  });

  it('shows a fresh code when an unscanned one expires', async () => {
    const blocked = deferred<{ serverName?: string }>();
    const h = setup(QrIntent.SignIn, { negotiateProtocols: () => blocked.promise });
    void h.controller.start();
    await vi.waitFor(() => expect(h.controller.current.phase).toBe(QrPhase.ShowingCode));

    h.flows[0].failWith(ClientRendezvousFailureReason.Expired);
    await vi.waitFor(() => expect(h.flows).toHaveLength(2));
    await vi.waitFor(() => expect(h.controller.current.phase).toBe(QrPhase.ShowingCode));
  });

  it('turns a failure reported by the other side into an error', async () => {
    const blocked = deferred<{ serverName?: string }>();
    const h = setup(QrIntent.SignIn, { negotiateProtocols: () => blocked.promise });
    void h.controller.start();
    await vi.waitFor(() => expect(h.controller.current.phase).toBe(QrPhase.ShowingCode));

    h.flows[0].failWith(ClientRendezvousFailureReason.UserDeclined);
    expect(h.controller.current).toEqual({
      phase: QrPhase.Error,
      failure: ClientRendezvousFailureReason.UserDeclined,
    });
  });

  it('a cancel after the end is a no-op', async () => {
    const h = setup(QrIntent.SignIn);
    await h.controller.start();
    await h.controller.submitCheckCode('42');
    await h.controller.cancel();
    expect(h.flows[0].calls).not.toContain(`cancel:"${MSC4108FailureReason.UserCancelled}"`);
  });

  it('reports a server without a rendezvous as unsupported', async () => {
    const h = setup(
      QrIntent.SignIn,
      {},
      {
        loadRendezvous: async () =>
          ({
            signInByGeneratingQR: async () => {
              throw new Error('404');
            },
          }) as never,
      },
    );
    await h.controller.start();
    expect(h.controller.current.failure).toBe(ClientRendezvousFailureReason.HomeserverLacksSupport);
  });
});

describe('approval page check', () => {
  it('accepts pages on the issuer or device endpoint origin only', () => {
    expect(isApprovalPageOf('https://auth.example.org/link?code=1', METADATA)).toBe(true);
    expect(isApprovalPageOf('https://auth.example.org.evil/link', METADATA)).toBe(false);
    expect(isApprovalPageOf('http://auth.example.org/link', METADATA)).toBe(false);
    expect(isApprovalPageOf('https://user:pw@auth.example.org/link', METADATA)).toBe(false);
    expect(isApprovalPageOf('javascript:alert(1)', METADATA)).toBe(false);
    expect(isApprovalPageOf('not a url', METADATA)).toBe(false);
  });
});

describe('helpers', () => {
  it('normalizes typed check codes', () => {
    expect(normalizeCheckCode(' 4-2 ')).toBe('42');
  });

  it('makes ten-letter device IDs', () => {
    expect(randomDeviceId()).toMatch(/^[A-Z]{10}$/);
  });

  it('takes a base URL as is and discovers a server name', async () => {
    expect(await resolveServerUrls('https://hs.example.org/')).toEqual({
      homeserverUrl: 'https://hs.example.org',
    });
    const find = vi.fn(async () => ({
      'm.homeserver': { base_url: 'https://matrix.example.org' },
      'm.identity_server': { base_url: 'https://id.example.org' },
    }));
    expect(await resolveServerUrls('example.org', find as never)).toEqual({
      homeserverUrl: 'https://matrix.example.org',
      identityServerUrl: 'https://id.example.org',
    });
    expect(find).toHaveBeenCalledWith('example.org');
  });

  it('has words for every failure', () => {
    const all = [
      ...Object.values(MSC4108FailureReason),
      ...Object.values(ClientRendezvousFailureReason),
      ...Object.values(QrLocalFailure),
    ];
    all.forEach((f) => {
      const { title, message } = describeQrFailure(f, QrIntent.Link);
      expect(title).not.toBe('');
      expect(message).not.toBe('');
    });
  });
});
