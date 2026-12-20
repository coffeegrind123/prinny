import {
  AutoDiscovery,
  createClient,
  type MatrixClient,
  OAuth2,
  OAuthGrantType,
  type ValidatedAuthMetadata,
} from 'matrix-js-sdk';
import type {
  RendezvousFailureListener,
  SignInWithQRFlow,
  SignInWithQRSecrets,
} from 'matrix-js-sdk/lib/rendezvous';
// These two files import nothing; the rendezvous index pulls in the crypto WASM.
import {
  ClientRendezvousFailureReason,
  MSC4108FailureReason,
  type RendezvousFailureReason,
} from 'matrix-js-sdk/lib/rendezvous/RendezvousFailureReason';
import { RendezvousError } from 'matrix-js-sdk/lib/rendezvous/RendezvousError';

/**
 * Sign in with QR code, MSC4108 (the 2024 version, the one matrix-js-sdk 45 implements), both
 * ways round, as Element web 1.12.36 does (`components/views/auth/LoginWithQR.tsx`):
 *
 *  - Link: this device is signed in and shows the code; the new device scans it, signs in through
 *    the server's device authorization grant, and receives this account's cross-signing keys and
 *    backup key.
 *  - Sign in: this device is new and shows the code; a signed-in device scans it, approves, and
 *    sends the keys.
 *
 * Neither side scans: like Element web, this client only shows codes.
 *
 *            Link (this device signed in)        Sign in (this device new)
 *  Showing   QR code                             QR code
 *            ── other device scans, channel up ──
 *  Check     type the 2 digits shown there       type the 2 digits shown there
 *  Waiting   approve in the browser, then        show the user code, wait for the
 *            send the keys                       other device, receive the keys
 *
 * The check code is what makes the channel trustworthy: the side that showed the code cannot
 * otherwise tell whose device answered. Nothing past the channel set-up is sent before it matches.
 *
 * The SDK's rendezvous module imports the crypto WASM, so it is loaded only when a flow starts.
 */

export const MSC4108_FEATURE = 'org.matrix.msc4108';

export enum QrIntent {
  /** This device is signed in and lets a new one sign in. */
  Link = 'link',
  /** This device is new and signs in with the help of a signed-in one. */
  SignIn = 'sign_in',
}

export enum QrPhase {
  Loading = 'loading',
  ShowingCode = 'showing_code',
  CheckCode = 'check_code',
  /** Link only: the browser did not open the approval page itself, so the user opens it. */
  OpenApproval = 'open_approval',
  Waiting = 'waiting',
  Done = 'done',
  Error = 'error',
}

/** Failures of our own, beside the SDK's `RendezvousFailureReason`s. */
export enum QrLocalFailure {
  CheckCodeMismatch = 'check_code_mismatch',
  /** Link: the new device sent an approval page that is not our server's OAuth provider. */
  UntrustedApprovalPage = 'untrusted_approval_page',
}

export type QrFailure = RendezvousFailureReason | QrLocalFailure;

export type QrLoginState = {
  phase: QrPhase;
  /** The QR payload, while showing it. */
  code?: Uint8Array;
  /** Sign in: the device authorization grant's user code, shown while waiting. */
  userCode?: string;
  /** Link: the approval page, when it has to be opened by hand. */
  approvalUri?: string;
  failure?: QrFailure;
  /** The last check code typed did not match; the phase stays `CheckCode`. */
  checkCodeMismatch?: boolean;
};

/** What a sign in hands back to be stored as the new session. */
export type QrSignInResult = {
  homeserverUrl: string;
  identityServerUrl?: string;
  clientId: string;
  deviceId: string;
  accessToken: string;
  refreshToken?: string;
  secrets?: SignInWithQRSecrets;
};

type RendezvousModule = typeof import('matrix-js-sdk/lib/rendezvous');

/** Everything the controller reaches outside itself, replaced in tests. */
export type QrLoginDeps = {
  loadRendezvous: () => Promise<RendezvousModule>;
  /** Link: open the approval page; false when the browser blocked it. */
  openApprovalPage: (uri: string) => boolean;
  /** Sign in: discovery, auth metadata and client registration for the server the other device named. */
  prepareSignIn: (serverNameOrBaseUrl: string) => Promise<PreparedSignIn>;
  newDeviceId: () => string;
  sleep: (ms: number) => Promise<void>;
};

export type PreparedSignIn = {
  homeserverUrl: string;
  identityServerUrl?: string;
  metadata: ValidatedAuthMetadata;
  clientId: string;
};

const DEVICE_ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DEVICE_ID_LENGTH = 10;

/** A device ID like the ones Synapse and MAS hand out: ten capital letters, from WebCrypto. */
export const randomDeviceId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(DEVICE_ID_LENGTH));
  return Array.from(bytes, (b) => DEVICE_ID_CHARS[b % DEVICE_ID_CHARS.length]).join('');
};

/** The check code as typed, without the spaces or dashes people add. */
export const normalizeCheckCode = (typed: string): string => typed.replace(/[\s-]/g, '');

/**
 * The 2024 version of MSC4108 says the other device sends a server name; in practice the Rust SDK
 * (Element X) sometimes sends a base URL. Take either, as Element does.
 */
export const resolveServerUrls = async (
  serverNameOrBaseUrl: string,
  findClientConfig: typeof AutoDiscovery.findClientConfig = (name) =>
    AutoDiscovery.findClientConfig(name),
): Promise<{ homeserverUrl?: string; identityServerUrl?: string }> => {
  if (/^https?:\/\//.test(serverNameOrBaseUrl)) {
    return { homeserverUrl: serverNameOrBaseUrl.replace(/\/+$/, '') };
  }
  const config = await findClientConfig(serverNameOrBaseUrl);
  return {
    homeserverUrl: config?.['m.homeserver']?.base_url ?? undefined,
    identityServerUrl: config?.['m.identity_server']?.base_url ?? undefined,
  };
};

/**
 * What this client registers as with the server's OAuth provider. Only the device authorization
 * grant and refreshing: there is no redirect, so no redirect URI and no `code` response type
 * (MAS refuses `code` without the authorization code grant, measured on MAS 1.31).
 */
export const QR_CLIENT_METADATA = {
  client_name: 'Prinny',
  client_uri: 'https://prinny.app/',
  grant_types: [OAuthGrantType.DeviceAuthorization, OAuthGrantType.RefreshToken] as [
    string,
    ...string[],
  ],
  // The SDK fills in `["code"]` unless the key is present.
  response_types: undefined,
  token_endpoint_auth_method: 'none',
};

/**
 * Whether a device authorization approval page belongs to this OAuth provider: on the origin of
 * its issuer or of its device authorization endpoint (MAS serves both from one origin). The
 * origin includes the scheme, so an https provider never sends us to an http page.
 */
export const isApprovalPageOf = (uri: string, metadata: ValidatedAuthMetadata): boolean => {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  const origins = [metadata.issuer, metadata.device_authorization_endpoint].flatMap((u) => {
    try {
      return u ? [new URL(u).origin] : [];
    } catch {
      return [];
    }
  });
  return origins.includes(url.origin);
};

/** The production `prepareSignIn`. */
export const prepareSignIn = async (serverNameOrBaseUrl: string): Promise<PreparedSignIn> => {
  const { homeserverUrl, identityServerUrl } = await resolveServerUrls(serverNameOrBaseUrl);
  if (!homeserverUrl) throw new Error(`Could not find the homeserver of ${serverNameOrBaseUrl}`);

  // Not the client used for the channel: the account may live on another server.
  const metadata = await createClient({ baseUrl: homeserverUrl }).getAuthMetadata();
  if (!metadata.grant_types_supported.includes(OAuthGrantType.DeviceAuthorization)) {
    throw new Error('The homeserver does not offer the device authorization grant');
  }
  const clientId = await OAuth2.registerClient(metadata, QR_CLIENT_METADATA);
  return { homeserverUrl, identityServerUrl, metadata, clientId };
};

export enum LinkSupport {
  Available = 'available',
  /** The homeserver lacks MSC4108 or the device authorization grant. */
  NoServerSupport = 'no_server_support',
  /** This device does not hold the account's cross-signing keys, so it has nothing to hand over. */
  NoIdentityHere = 'no_identity_here',
}

/**
 * Whether this signed-in client can let a new device sign in: the server runs MSC4108 with the
 * device authorization grant, and this device holds the identity it would hand over.
 */
export const linkNewDeviceSupport = async (mx: MatrixClient): Promise<LinkSupport> => {
  const { isSignInWithQRAvailable } = await import('matrix-js-sdk/lib/rendezvous');
  if (!(await isSignInWithQRAvailable(mx).catch(() => false))) return LinkSupport.NoServerSupport;
  const crypto = mx.getCrypto();
  if (!crypto?.exportSecretsBundle) return LinkSupport.NoIdentityHere;
  const ready = await crypto.isCrossSigningReady().catch(() => false);
  return ready ? LinkSupport.Available : LinkSupport.NoIdentityHere;
};

/**
 * One run of the flow, from showing a code to the end. Drive it with `start`, `submitCheckCode`,
 * `approvalOpened`, `decline` and `cancel`; read it through `onChange`. A new attempt is a new
 * controller.
 */
export class QrLoginController {
  private state: QrLoginState = { phase: QrPhase.Loading };

  private flow?: SignInWithQRFlow;

  private prepared?: PreparedSignIn;

  private abort = new AbortController();

  private settled = false;

  public constructor(
    private readonly intent: QrIntent,
    /** Link: the signed-in client. Sign in: a bare client on the server whose rendezvous we use. */
    private readonly client: MatrixClient,
    private readonly deps: QrLoginDeps,
    private readonly onChange: (state: QrLoginState) => void,
    /** Sign in only: store the new session. Called once, before the flow reports `Done`. */
    private readonly onSignedIn?: (result: QrSignInResult) => Promise<void>,
  ) {}

  public get current(): QrLoginState {
    return this.state;
  }

  public async start(): Promise<void> {
    const rendezvous = await this.deps.loadRendezvous();
    if (this.abort.signal.aborted) return;

    let flow: SignInWithQRFlow;
    try {
      flow =
        this.intent === QrIntent.SignIn
          ? await rendezvous.signInByGeneratingQR(this.client, this.onFailure, this.abort.signal)
          : await rendezvous.linkNewDeviceByGeneratingQR(
              this.client,
              this.onFailure,
              this.abort.signal,
            );
    } catch (err) {
      if (this.abort.signal.aborted) return;
      console.error('[qr-login] could not create the rendezvous', err);
      this.fail(ClientRendezvousFailureReason.HomeserverLacksSupport);
      return;
    }
    if (this.abort.signal.aborted) return;
    this.flow = flow;
    this.set({ phase: QrPhase.ShowingCode, code: flow.code });

    try {
      const { serverName, baseUrl } = await flow.negotiateProtocols();
      if (this.abort.signal.aborted) return;

      if (this.intent === QrIntent.SignIn) {
        const server = baseUrl ?? serverName;
        if (!server) {
          throw new RendezvousError('No homeserver named', ClientRendezvousFailureReason.Unknown);
        }
        try {
          this.prepared = await this.deps.prepareSignIn(server);
        } catch (err) {
          console.error('[qr-login] the other device names a server we cannot sign in to', err);
          await this.cancelWith(ClientRendezvousFailureReason.HomeserverLacksSupport);
          return;
        }
      }
      // The channel is up but not trusted until the user types the code the other device shows.
      this.set({ phase: QrPhase.CheckCode });
    } catch (err) {
      await this.failFromError(err);
    }
  }

  /** The user typed the check code shown on the other device. */
  public async submitCheckCode(typed: string): Promise<void> {
    const { flow } = this;
    if (!flow || this.state.phase !== QrPhase.CheckCode) return;
    if (normalizeCheckCode(typed) !== flow.checkCode) {
      this.set({ phase: QrPhase.CheckCode, checkCodeMismatch: true });
      return;
    }

    try {
      if (this.intent === QrIntent.Link) await this.approveAsExisting(flow);
      else await this.approveAsNew(flow);
    } catch (err) {
      await this.failFromError(err);
    }
  }

  /** Link: the user opened the approval page by hand. */
  public approvalOpened(): void {
    if (this.state.phase === QrPhase.OpenApproval) this.set({ phase: QrPhase.Waiting });
  }

  /** Refuse at the check-code step: the other device is told the user said no. */
  public async decline(): Promise<void> {
    const { flow } = this;
    this.settled = true;
    if (!flow) return;
    try {
      if (this.intent === QrIntent.Link) await flow.declineLoginOnExistingDevice();
      else await flow.cancel(MSC4108FailureReason.UserCancelled);
    } catch (err) {
      console.warn('[qr-login] could not tell the other device', err);
    }
    this.abort.abort();
  }

  /** Stop wherever the flow is. Safe to call when it already ended. */
  public async cancel(): Promise<void> {
    if (this.settled) return;
    this.settled = true;
    const { flow } = this;
    this.abort.abort();
    if (!flow) return;
    try {
      await flow.cancel(MSC4108FailureReason.UserCancelled);
    } catch {
      // The abort above already detached the flow; a failed cancel only means the server
      // expires the rendezvous itself.
    }
  }

  private async approveAsExisting(flow: SignInWithQRFlow): Promise<void> {
    this.set({ phase: QrPhase.Loading });
    const { verificationUri } = await flow.deviceAuthorizationGrant();
    if (this.abort.signal.aborted) return;

    // The new device names the page; open it only when it is our own server's OAuth provider.
    if (verificationUri && !(await this.isOwnApprovalPage(verificationUri))) {
      console.error(
        '[qr-login] refusing an approval page off our OAuth provider:',
        verificationUri,
      );
      this.fail(QrLocalFailure.UntrustedApprovalPage);
      try {
        await flow.cancel(MSC4108FailureReason.UserCancelled);
      } catch {
        // The rendezvous expires on its own.
      }
      return;
    }

    if (verificationUri && !this.deps.openApprovalPage(verificationUri)) {
      this.set({ phase: QrPhase.OpenApproval, approvalUri: verificationUri });
    } else {
      this.set({ phase: QrPhase.Waiting });
    }

    // Resolves once the new device has signed in and been sent the keys.
    await flow.shareSecrets();
    this.finish();
  }

  private async isOwnApprovalPage(uri: string): Promise<boolean> {
    let metadata: ValidatedAuthMetadata;
    try {
      metadata = await this.client.getAuthMetadata();
    } catch {
      return false;
    }
    return isApprovalPageOf(uri, metadata);
  }

  private async approveAsNew(flow: SignInWithQRFlow): Promise<void> {
    const { prepared } = this;
    if (!prepared) throw new Error('No server prepared for the sign in');
    const { metadata, clientId } = prepared;
    const deviceId = this.deps.newDeviceId();

    this.set({ phase: QrPhase.Loading });
    const { userCode } = await flow.deviceAuthorizationGrant({ metadata, clientId, deviceId });
    if (this.abort.signal.aborted) return;
    this.set({ phase: QrPhase.Waiting, userCode });

    const tokens = await flow.completeLoginOnNewDevice({ clientId });
    if (!tokens || this.abort.signal.aborted) return;
    const { secrets } = await flow.shareSecrets();
    if (this.abort.signal.aborted) return;

    this.settled = true;
    await this.onSignedIn?.({
      homeserverUrl: prepared.homeserverUrl,
      identityServerUrl: prepared.identityServerUrl,
      clientId,
      deviceId,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      secrets,
    });
    this.finish();
  }

  /** The SDK's failure callback: the other side cancelled, the rendezvous expired, and so on. */
  private onFailure: RendezvousFailureListener = (reason) => {
    if (this.settled || this.state.phase === QrPhase.Error) return;
    // An unscanned code expired: show a fresh one rather than an error, as Element does.
    if (
      reason === ClientRendezvousFailureReason.Expired &&
      this.state.phase === QrPhase.ShowingCode
    ) {
      void this.restart();
      return;
    }
    console.warn('[qr-login] rendezvous failed:', reason);
    this.fail(reason);
  };

  private async restart(): Promise<void> {
    this.abort.abort();
    this.abort = new AbortController();
    this.flow = undefined;
    this.set({ phase: QrPhase.Loading });
    // Keeps the swap from flickering.
    await this.deps.sleep(1000);
    await this.start();
  }

  private async failFromError(err: unknown): Promise<void> {
    if (this.abort.signal.aborted || this.settled) return;
    console.error('[qr-login] the flow failed', err);
    const reason =
      err instanceof RendezvousError ? err.code : ClientRendezvousFailureReason.Unknown;
    await this.cancelWith(reason);
  }

  /** Tell the other device, rather than leave it waiting for the rendezvous to expire. */
  private async cancelWith(reason: RendezvousFailureReason): Promise<void> {
    this.fail(reason);
    try {
      await this.flow?.cancel(reason);
    } catch (err) {
      console.warn('[qr-login] could not cancel the rendezvous', err);
    }
  }

  private fail(failure: QrFailure): void {
    this.settled = true;
    this.set({ phase: QrPhase.Error, failure });
  }

  private finish(): void {
    this.settled = true;
    this.set({ phase: QrPhase.Done });
  }

  private set(state: QrLoginState): void {
    this.state = state;
    this.onChange(state);
  }
}

export type QrFailureText = { title: string; message: string };

/** Plain words for every way the flow can end badly; keyed like Element's error screens. */
export const describeQrFailure = (
  failure: QrFailure | undefined,
  intent: QrIntent,
): QrFailureText => {
  const other = intent === QrIntent.Link ? 'the new device' : 'your other device';
  switch (failure) {
    case MSC4108FailureReason.UnsupportedProtocol:
      return {
        title: 'Sign in method not supported',
        message: `The homeserver does not offer the sign in that ${other} asked for.`,
      };
    case MSC4108FailureReason.UserCancelled:
      return { title: 'Sign in cancelled', message: `The sign in was cancelled on ${other}.` };
    case ClientRendezvousFailureReason.UserDeclined:
      return { title: 'Sign in declined', message: `The sign in was declined on ${other}.` };
    case MSC4108FailureReason.AuthorizationExpired:
    case ClientRendezvousFailureReason.Expired:
      return {
        title: 'The code expired',
        message: 'The sign in was not completed in time. Start again for a new code.',
      };
    case ClientRendezvousFailureReason.InsecureChannelDetected:
      return {
        title: 'Connection not secure',
        message:
          'The secure connection between the two devices could not be confirmed. Start again on both devices, on a network you trust. If it happens again, someone may be listening in.',
      };
    case ClientRendezvousFailureReason.OtherDeviceAlreadySignedIn:
      return {
        title: 'Already signed in',
        message: 'That device is already signed in to an account.',
      };
    case ClientRendezvousFailureReason.OtherDeviceNotSignedIn:
      return { title: 'Not signed in', message: 'The other device is not signed in.' };
    case ClientRendezvousFailureReason.HomeserverLacksSupport:
      return {
        title: 'QR code sign in not available',
        message:
          intent === QrIntent.Link
            ? 'Your homeserver does not support signing in a new device with a QR code.'
            : 'This homeserver, or the one your other device uses, does not support signing in with a QR code.',
      };
    case ClientRendezvousFailureReason.ETagMissing:
      return {
        title: 'Something went wrong',
        message:
          'The homeserver, or a proxy in front of it, strips the ETag header the sign in needs.',
      };
    case MSC4108FailureReason.DeviceAlreadyExists:
      return {
        title: 'Something went wrong',
        message: 'The new device asked for a device ID your account already uses. Start again.',
      };
    case MSC4108FailureReason.DeviceNotFound:
      return {
        title: 'Something went wrong',
        message: 'The new device did not appear on your account in time. Start again.',
      };
    case QrLocalFailure.UntrustedApprovalPage:
      return {
        title: 'Sign in stopped',
        message:
          "The new device asked to open a page that is not your homeserver's sign in page, so the sign in was stopped. Only scan the code with your own device.",
      };
    case QrLocalFailure.CheckCodeMismatch:
      return { title: 'Wrong code', message: 'The code does not match the other device.' };
    default:
      return {
        title: 'Something went wrong',
        message: 'The sign in stopped unexpectedly. Start again.',
      };
  }
};
